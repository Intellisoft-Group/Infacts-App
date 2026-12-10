import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../models/models.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode, this.body});
  final String message;
  final int? statusCode;
  final Object? body;

  bool get isUnauthorized => statusCode == 401;

  @override
  String toString() => 'ApiException($statusCode): $message';
}

/// HTTP client for the Infacts Next.js API (`/api/v1/...`).
///
/// Production base: `https://api.infacts.net` (staff desk is `https://desk.infacts.net`).
///
/// Base URL resolution (first match wins):
///  1. the `baseUrl` constructor argument
///  2. `--dart-define=NEXT_PUBLIC_API_URL=…` (or `INFACTS_API_URL`) — override for local debug
///  3. live API `https://api.infacts.net`
class ApiClient {
  ApiClient({
    String? baseUrl,
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 20),
    this.onUnauthorized,
  }) : baseUrl = _trim(baseUrl ?? defaultBaseUrl),
       _http = httpClient ?? http.Client();

  static const String _envPublic = String.fromEnvironment(
    'NEXT_PUBLIC_API_URL',
  );
  static const String _envInfacts = String.fromEnvironment('INFACTS_API_URL');

  /// Live Reader/Reporter API host.
  static const String productionBaseUrl = 'https://api.infacts.net';

  /// Local overrides (pass via `--dart-define=NEXT_PUBLIC_API_URL=…`).
  static const String androidEmulatorBaseUrl = 'http://10.0.2.2:3000';
  static const String localBaseUrl = 'http://localhost:3000';
  static const String apiPrefix = '/api/v1';

  static String get defaultBaseUrl {
    if (_envPublic.isNotEmpty) return _envPublic;
    if (_envInfacts.isNotEmpty) return _envInfacts;
    return productionBaseUrl;
  }

  static String _trim(String s) =>
      s.endsWith('/') ? s.substring(0, s.length - 1) : s;

  String baseUrl;
  final Duration timeout;
  final http.Client _http;

  /// Called when the server answers 401 (e.g. to clear the session).
  final void Function()? onUnauthorized;

  String? accessToken;

  Uri uri(String path, [Map<String, dynamic>? query]) {
    final p = path.startsWith('/') ? path : '/$path';
    final full = p.startsWith(apiPrefix) ? p : '$apiPrefix$p';
    final q = <String, String>{
      for (final e in (query ?? {}).entries)
        if (e.value != null) e.key: '${e.value}',
    };
    return Uri.parse('$baseUrl$full')
        .replace(queryParameters: q.isEmpty ? null : q);
  }

  Map<String, String> get _headers => {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    if (accessToken != null) 'Authorization': 'Bearer $accessToken',
  };

  Future<dynamic> get(
    String path, {
    Map<String, dynamic>? query,
    Duration? timeout,
  }) =>
      _send('GET', path, query: query, timeout: timeout);
  Future<dynamic> post(String path, {Object? body}) =>
      _send('POST', path, body: body);
  Future<dynamic> put(String path, {Object? body}) =>
      _send('PUT', path, body: body);
  Future<dynamic> patch(String path, {Object? body}) =>
      _send('PATCH', path, body: body);
  Future<dynamic> delete(String path, {Object? body}) =>
      _send('DELETE', path, body: body);

  Future<dynamic> _send(
    String method,
    String path, {
    Map<String, dynamic>? query,
    Object? body,
    Duration? timeout,
  }) async {
    final req = http.Request(method, uri(path, query))
      ..headers.addAll(_headers);
    if (body != null) req.body = jsonEncode(body);
    final wait = timeout ?? this.timeout;
    try {
      final streamed = await _http.send(req).timeout(wait);
      final res = await http.Response.fromStream(streamed);
      dynamic decoded;
      if (res.body.isNotEmpty) {
        try {
          decoded = jsonDecode(utf8.decode(res.bodyBytes));
        } catch (_) {
          decoded = res.body;
        }
      }
      if (res.statusCode >= 200 && res.statusCode < 300) return decoded;
      if (res.statusCode == 401) onUnauthorized?.call();
      final msg = decoded is Map && decoded['error'] != null
          ? '${decoded['error']}'
          : 'Request failed (${res.statusCode})';
      throw ApiException(msg, statusCode: res.statusCode, body: decoded);
    } on TimeoutException {
      throw ApiException('The server took too long to respond.');
    } on http.ClientException catch (e) {
      throw ApiException('Cannot reach server: ${e.message}');
    }
  }

  void close() => _http.close();

  // ---- helpers ---------------------------------------------------------

  static List<Map<String, dynamic>> _items(dynamic d, [String key = 'items']) {
    final raw = d is List
        ? d
        : (d is Map ? (d[key] ?? d['data'] ?? d['results']) : null);
    if (raw is! List) return [];
    return raw
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  static Map<String, dynamic> _obj(dynamic d, [String? key]) {
    if (d is Map) {
      final inner = key != null ? d[key] : null;
      return Map<String, dynamic>.from(inner is Map ? inner : d);
    }
    return {};
  }

  // ---- auth ------------------------------------------------------------

  Future<Map<String, dynamic>> requestOtp(
    String phone, {
    String? client,
  }) async =>
      _obj(
        await post(
          '/auth/otp/request',
          body: {
            'phone': phone,
            if (client != null && client.isNotEmpty) 'client': client,
          },
        ),
      );

  /// Returns the raw session payload: `{accessToken, refreshToken, user}`.
  Future<AuthSession> verifyOtp(
    String phone,
    String code, {
    String? client,
  }) async =>
      AuthSession.fromJson(
        _obj(
          await post(
            '/auth/otp/verify',
            body: {
              'phone': phone,
              'code': code,
              if (client != null && client.isNotEmpty) 'client': client,
            },
          ),
        ),
      );

  /// Phone-only sign-in (no OTP). Creates or resumes a reader session.
  Future<AuthSession> phoneSignIn(
    String phone, {
    String? language,
  }) async =>
      AuthSession.fromJson(
        _obj(
          await post(
            '/auth/phone',
            body: {
              'phone': phone,
              if (language != null && language.isNotEmpty) 'language': language,
            },
          ),
        ),
      );

  Future<AuthSession> guestSignIn({String? language}) async =>
      AuthSession.fromJson(
        _obj(await post('/auth/guest', body: {'language': language})),
      );

  Future<AuthSession> login(String identifier, String password) async =>
      AuthSession.fromJson(
        _obj(
          await post(
            '/auth/login',
            body: {'identifier': identifier, 'password': password},
          ),
        ),
      );

  Future<AuthSession> refresh(String refreshToken) async =>
      AuthSession.fromJson(
        _obj(await post('/auth/refresh', body: {'refreshToken': refreshToken})),
      );

  Future<void> logout({String? fcmToken}) =>
      post('/auth/logout', body: {
        if (fcmToken != null && fcmToken.isNotEmpty) 'fcmToken': fcmToken,
      });

  Future<User> me() async => User.fromJson(_obj(await get('/me'), 'user'));

  Future<User> updateMe(Map<String, dynamic> patch) async {
    final raw = await this.patch('/me', body: patch);
    // When the client sent an FCM token, surface upsert failure so push can retry.
    if (patch.containsKey('fcmToken') &&
        raw is Map &&
        raw['fcmOk'] == false) {
      throw ApiException(
        '${raw['fcmError'] ?? 'FCM registration failed'}',
        statusCode: 502,
        body: raw,
      );
    }
    return User.fromJson(_obj(raw, 'user'));
  }

  // ---- reader: feed & discovery ---------------------------------------

  Future<FeedPage> feed({
    int page = 1,
    String? date,
    String? categoryId,
    String? language,
    String? locationId,
  }) async {
    final d = await get(
      '/feed',
      query: {
        'page': page,
        'date': date,
        'category': categoryId,
        'language': language,
        'locationId': locationId,
      },
      // Feed can be slow on cold VPS / large place ranking — slightly longer than default.
      timeout: const Duration(seconds: 30),
    );
    return FeedPage.fromJson(d);
  }

  Future<Story> story(String id) async =>
      Story.fromJson(_obj(await get('/stories/$id'), 'story'));

  Future<List<Story>> discover({String? language, String? locationId}) async =>
      _items(await get('/discover', query: {
        'language': language,
        'locationId': locationId,
      })).map(Story.fromJson).toList();

  Future<List<Map<String, dynamic>>> categories() async =>
      _items(await get('/categories'));

  Future<List<Map<String, dynamic>>> locations({String? parentId, String? q}) async =>
      _items(await get('/locations', query: {'parentId': parentId, 'q': q}));

  /// Nearest catalog town for a GPS fix.
  /// Throws [ApiException] on 404 with a clear message (India coverage / no match).
  Future<Map<String, dynamic>?> nearestLocation({required double lat, required double lng}) async {
    final d = await get('/locations/nearest', query: {'lat': lat, 'lng': lng});
    if (d is! Map) return null;
    final item = d['item'];
    if (item is Map) return Map<String, dynamic>.from(item);
    return null;
  }

  Future<List<Story>> search(String q, {String? language, String? locationId}) async =>
      _items(await get('/search', query: {
        'q': q,
        'language': language,
        'locationId': locationId,
      })).map(Story.fromJson).toList();

  Future<List<Story>> categoryFeed(
    String categoryId, {
    String? locationId,
    String? language,
  }) async =>
      _items(await get(
        '/categories/$categoryId/stories',
        query: {
          'locationId': locationId,
          'language': language,
        },
      )).map(Story.fromJson).toList();

  Future<List<Story>> savedStories() async =>
      _items(await get('/me/saved')).map(Story.fromJson).toList();
  Future<List<Story>> likedStories() async =>
      _items(await get('/me/liked')).map(Story.fromJson).toList();
  Future<List<Story>> historyStories() async =>
      _items(await get('/me/history')).map(Story.fromJson).toList();

  Future<void> likeStory(String id, {bool like = true}) =>
      like ? post('/stories/$id/like') : delete('/stories/$id/like');

  Future<void> dislikeStory(String id, {bool dislike = true}) =>
      dislike ? post('/stories/$id/dislike') : delete('/stories/$id/dislike');

  Future<List<Map<String, dynamic>>> storyComments(String id) async =>
      _items(await get('/stories/$id/comments'));

  Future<Map<String, dynamic>> postStoryComment(String id, String body) async =>
      _obj(await post('/stories/$id/comments', body: {'body': body}));

  Future<void> saveStory(String id, {bool save = true}) =>
      save ? post('/stories/$id/save') : delete('/stories/$id/save');
  Future<void> reportStory(String id, String reason) =>
      post('/stories/$id/report', body: {'reason': reason});

  /// Records a qualifying view (client sends once the card was visible 3+ s).
  Future<void> recordView(String id, {int seconds = 3}) =>
      post('/stories/$id/view', body: {'seconds': seconds});

  /// Records a share from the in-app share sheet (copy or system share).
  Future<void> recordShare(String id) => post('/stories/$id/share');

  Future<List<Map<String, dynamic>>> notifications() async =>
      _items(await get('/notifications'));

  /// Unread count from `GET /notifications`.
  /// Prefers `unreadTotal` (full inbox); falls back to page `unread` / item scan.
  Future<int> notificationsUnreadCount() async {
    final d = await get('/notifications');
    if (d is Map) {
      if (d['unreadTotal'] is num) return (d['unreadTotal'] as num).toInt();
      if (d['unread'] is num) return (d['unread'] as num).toInt();
    }
    return _items(d).where((n) => n['read'] != true).length;
  }

  /// Authenticated multipart upload (`POST /me/media`) for KYC / profile images.
  /// Returns `{ id, url, purpose }` from the `item` payload.
  Future<Map<String, dynamic>> uploadUserMedia(
    List<int> bytes, {
    String filename = 'photo.jpg',
    String contentType = 'image/jpeg',
    String? purpose,
  }) async {
    if (bytes.isEmpty) {
      throw ApiException('Empty image upload');
    }
    final req = http.MultipartRequest('POST', uri('/me/media'));
    req.headers['Accept'] = 'application/json';
    if (accessToken != null) {
      req.headers['Authorization'] = 'Bearer $accessToken';
    }
    if (purpose != null && purpose.trim().isNotEmpty) {
      req.fields['purpose'] = purpose.trim();
    }
    // Filename extension helps the server pick mime when Content-Type is omitted.
    final safeName = filename.trim().isEmpty
        ? (contentType.contains('png')
            ? 'photo.png'
            : contentType.contains('webp')
                ? 'photo.webp'
                : 'photo.jpg')
        : filename.trim();
    req.files.add(
      http.MultipartFile.fromBytes('file', bytes, filename: safeName),
    );
    // KYC photos can be multi‑MB; allow longer than the default API timeout.
    final wait = timeout > const Duration(seconds: 45)
        ? timeout
        : const Duration(seconds: 60);
    try {
      final streamed = await _http.send(req).timeout(wait);
      final res = await http.Response.fromStream(streamed);
      dynamic decoded;
      if (res.body.isNotEmpty) {
        try {
          decoded = jsonDecode(utf8.decode(res.bodyBytes));
        } catch (_) {
          decoded = res.body;
        }
      }
      if (res.statusCode >= 200 && res.statusCode < 300) {
        return _obj(decoded, 'item');
      }
      if (res.statusCode == 401) onUnauthorized?.call();
      final msg = decoded is Map && decoded['error'] != null
          ? '${decoded['error']}'
          : 'Upload failed (${res.statusCode})';
      throw ApiException(msg, statusCode: res.statusCode, body: decoded);
    } on TimeoutException {
      throw ApiException('The server took too long to respond.');
    } on http.ClientException catch (e) {
      throw ApiException('Cannot reach server: ${e.message}');
    }
  }

  /// Marks notifications read. Pass [ids] or omit to mark all unread.
  Future<void> markNotificationsRead({List<String>? ids}) => post(
        '/notifications/read',
        body: {
          if (ids != null) 'ids': ids,
        },
      );

  /// Records a sponsored-slot click for campaign analytics.
  Future<void> recordAdClick(String adId) => post('/ads/$adId/click');

  /// Records a true view impression (card focused ≥ ~2s).
  Future<void> recordAdImpression(String adId) => post('/ads/$adId/impression');

  /// VIDEO: completed view when progress ≥ ~90%.
  Future<void> recordAdComplete(String adId) => post('/ads/$adId/complete');

  /// Submit a lead-form enquiry for a LIVE LEAD_FORM campaign.
  Future<String?> submitAdLead(String adId, Map<String, String> fields) async {
    final raw = await post('/ads/$adId/lead', body: {
      ...fields,
      'consent': true,
    });
    if (raw is Map && raw['thankYou'] != null) return '${raw['thankYou']}';
    return null;
  }

  Future<void> grievance(
    String message, {
    String? subject,
    String? name,
    String? email,
    String? phone,
  }) =>
      post('/grievances', body: {
        'message': message,
        if (subject != null && subject.trim().isNotEmpty) 'subject': subject.trim(),
        if (name != null && name.trim().isNotEmpty) 'name': name.trim(),
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
      });

  /// Admin-controlled Privacy / Terms / Contact copy for the Reader.
  Future<Map<String, dynamic>> legalDocs() async =>
      _obj(await get('/legal'), 'docs');

  /// Latest published app build for [platform] (`android` | `ios` | `web`).
  /// Returns null when Desk has no row for that platform.
  Future<AppReleaseInfo?> latestRelease(String platform) async {
    final d = await get('/releases/latest', query: {'platform': platform});
    if (d is! Map) return null;
    final raw = d['release'];
    if (raw == null) return null;
    if (raw is! Map) return null;
    return AppReleaseInfo.fromJson(Map<String, dynamic>.from(raw));
  }

  // ---- reader: local & trust features ---------------------------------

  Future<Map<String, dynamic>> myArea({String? locationId}) async =>
      _obj(await get('/my-area', query: {'locationId': locationId}));

  Future<Map<String, dynamic>> factCheck(String claim) async =>
      _obj(await post('/fact-check', body: {'claim': claim}));

  Future<Map<String, dynamic>> audioBrief({String? language}) async =>
      _obj(await get('/audio-brief', query: {'language': language}));

  // ---- reporter --------------------------------------------------------

  Future<Map<String, dynamic>> applyContributor(
    Map<String, dynamic> form,
  ) async => _obj(await post('/contributor/apply', body: form));

  Future<Map<String, dynamic>> applicationStatus() async =>
      _obj(await get('/contributor/application'));

  Future<void> setDuty(bool onDuty) =>
      post('/contributor/duty', body: {'onDuty': onDuty});

  Future<Map<String, dynamic>> reporterSummary() async =>
      _obj(await get('/contributor/summary'));

  Future<List<Story>> myStories({StoryStatus? status}) async => _items(
    await get(
      '/contributor/stories',
      query: {'status': status == null ? null : storyStatusToApi(status)},
    ),
  ).map(Story.fromJson).toList();

  Future<Story> submitStory(Map<String, dynamic> payload) async =>
      Story.fromJson(
        _obj(await post('/contributor/stories', body: payload), 'story'),
      );

  Future<List<Map<String, dynamic>>> deskMessages(String storyId) async =>
      _items(await get('/contributor/stories/$storyId/desk'));

  Future<void> sendDeskMessage(String storyId, String text) =>
      post('/contributor/stories/$storyId/desk', body: {'text': text});

  Future<List<Map<String, dynamic>>> tasks({bool mineOnly = false}) async =>
      _items(
        await get('/contributor/tasks', query: {'mine': mineOnly ? 1 : null}),
      );

  Future<void> claimTask(String taskId) =>
      post('/contributor/tasks/$taskId/claim');

  Future<Map<String, dynamic>> earnings() async =>
      _obj(await get('/contributor/earnings'));

  Future<Map<String, dynamic>> payoutProfile() async =>
      _obj(await get('/contributor/payout-profile'));

  Future<void> savePayoutProfile({required String upi, required String pan}) =>
      put('/contributor/payout-profile', body: {'upiId': upi, 'pan': pan});
}

class AuthSession {
  const AuthSession({this.accessToken, this.refreshToken, this.user});
  final String? accessToken;
  final String? refreshToken;
  final User? user;

  factory AuthSession.fromJson(Map<String, dynamic> j) => AuthSession(
    accessToken: (j['accessToken'] ?? j['token'])?.toString(),
    refreshToken: j['refreshToken']?.toString(),
    user: j['user'] is Map
        ? User.fromJson(Map<String, dynamic>.from(j['user'] as Map))
        : null,
  );
}
