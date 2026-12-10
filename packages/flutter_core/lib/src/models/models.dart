/// Domain models shared by the reader and reporter apps.
///
/// Parsing is deliberately tolerant: unknown / missing fields fall back to
/// sensible defaults so the apps keep working while the API evolves.
library;

import 'dart:ui' show Color;

DateTime? _date(Object? v) =>
    v == null ? null : DateTime.tryParse(v.toString());
int _int(Object? v, [int d = 0]) =>
    v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? d;
String? _str(Object? v) => v?.toString();
Map<String, dynamic> _map(Object? v) =>
    v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
List<Map<String, dynamic>> _list(Object? v) => v is List
    ? v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : [];

enum UserKind { reader, contributor, staff }

UserKind _userKind(Object? v) => switch ('$v'.toUpperCase()) {
  'CONTRIBUTOR' => UserKind.contributor,
  'STAFF' => UserKind.staff,
  _ => UserKind.reader,
};

class User {
  const User({
    required this.id,
    this.name,
    this.gender,
    this.profileCompletedAt,
    this.needsProfile = false,
    this.phone,
    this.email,
    this.avatarUrl,
    this.kind = UserKind.reader,
    this.language = 'en',
    this.guest = false,
    this.darkMode = false,
    this.onDuty = false,
    this.verifiedStaff = false,
    this.locationId,
    this.topics = const [],
    this.applicationStatus,
  });

  final String id;
  final String? name;
  /// API enum: MALE | FEMALE | OTHER | PREFER_NOT_TO_SAY
  final String? gender;
  final DateTime? profileCompletedAt;
  /// Phone-signed readers missing name or gender.
  final bool needsProfile;
  final String? phone;
  final String? email;
  final String? avatarUrl;
  final UserKind kind;
  final String language;
  final bool guest;
  final bool darkMode;
  final bool onDuty;
  final bool verifiedStaff;
  final String? locationId;
  final List<String> topics;

  /// Contributor application status: DRAFT / UNDER_REVIEW / APPROVED / REJECTED.
  final String? applicationStatus;

  bool get isStaff => kind == UserKind.staff;
  bool get isContributor => kind == UserKind.contributor;

  String get initials {
    final n = (name ?? '').trim();
    if (n.isEmpty) return 'I';
    final parts = n.split(RegExp(r'\s+'));
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return (parts.first.substring(0, 1) + parts.last.substring(0, 1))
        .toUpperCase();
  }

  factory User.fromJson(Map<String, dynamic> j) {
    final name = _str(j['name']);
    final gender = _str(j['gender'])?.toUpperCase();
    final guest = j['guest'] == true;
    final needs = j['needsProfile'] == true ||
        (!guest &&
            ((name ?? '').trim().isEmpty ||
                gender == null ||
                gender.isEmpty));
    return User(
      id: _str(j['id']) ?? '',
      name: name,
      gender: gender,
      profileCompletedAt: _date(j['profileCompletedAt']),
      needsProfile: needs,
      phone: _str(j['phone']),
      email: _str(j['email']),
      avatarUrl: _str(j['avatarUrl']),
      kind: _userKind(j['kind']),
      language: _str(j['language']) ?? 'en',
      guest: guest,
      darkMode: j['darkMode'] == true,
      onDuty: j['onDuty'] == true,
      verifiedStaff: j['verifiedStaff'] == true,
      locationId: _str(j['locationId']),
      topics: (j['topics'] is List)
          ? (j['topics'] as List).map((e) => '$e').toList()
          : const [],
      applicationStatus: _str(j['applicationStatus']),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'gender': gender,
    'profileCompletedAt': profileCompletedAt?.toIso8601String(),
    'needsProfile': needsProfile,
    'phone': phone,
    'email': email,
    'avatarUrl': avatarUrl,
    'kind': kind.name.toUpperCase(),
    'language': language,
    'guest': guest,
    'darkMode': darkMode,
    'onDuty': onDuty,
    'verifiedStaff': verifiedStaff,
    'locationId': locationId,
    'topics': topics,
    'applicationStatus': applicationStatus,
  };

  User copyWith({
    String? name,
    String? gender,
    DateTime? profileCompletedAt,
    bool? needsProfile,
    String? language,
    bool? darkMode,
    bool? onDuty,
    bool? guest,
    List<String>? topics,
    String? locationId,
    String? applicationStatus,
  }) => User(
    id: id,
    name: name ?? this.name,
    gender: gender ?? this.gender,
    profileCompletedAt: profileCompletedAt ?? this.profileCompletedAt,
    needsProfile: needsProfile ?? this.needsProfile,
    phone: phone,
    email: email,
    avatarUrl: avatarUrl,
    kind: kind,
    language: language ?? this.language,
    guest: guest ?? this.guest,
    darkMode: darkMode ?? this.darkMode,
    onDuty: onDuty ?? this.onDuty,
    verifiedStaff: verifiedStaff,
    locationId: locationId ?? this.locationId,
    topics: topics ?? this.topics,
    applicationStatus: applicationStatus ?? this.applicationStatus,
  );
}

/// A language edition of a story (headline + ~60 word body).
class StoryEdition {
  const StoryEdition({
    required this.language,
    required this.headline,
    required this.body,
    this.id,
    this.wordCount = 0,
  });

  final String? id;
  final String language;
  final String headline;
  final String body;
  final int wordCount;

  factory StoryEdition.fromJson(Map<String, dynamic> j) => StoryEdition(
    id: _str(j['id']),
    language: _str(j['language']) ?? 'en',
    headline: _str(j['headline']) ?? '',
    body: _str(j['body']) ?? '',
    wordCount: _int(j['wordCount']),
  );

  Map<String, dynamic> toJson() => {
    'language': language,
    'headline': headline,
    'body': body,
    'wordCount': wordCount,
  };
}

enum StoryStatus { draft, inReview, scheduled, published, rejected, archived }

StoryStatus _status(Object? v) => switch ('$v'.toUpperCase()) {
  'IN_REVIEW' => StoryStatus.inReview,
  'SCHEDULED' => StoryStatus.scheduled,
  'PUBLISHED' => StoryStatus.published,
  'REJECTED' => StoryStatus.rejected,
  'ARCHIVED' => StoryStatus.archived,
  _ => StoryStatus.draft,
};

String storyStatusToApi(StoryStatus s) => switch (s) {
  StoryStatus.inReview => 'IN_REVIEW',
  _ => s.name.toUpperCase(),
};

enum StoryKind { news, breaking, live, video, poll, sponsored }

/// One poll answer (label + current share in percent).
class PollOption {
  const PollOption(this.label, this.percent);
  final String label;
  final int percent;
}

enum Reach { local, district, state, national }

class Story {
  const Story({
    required this.id,
    this.kind = StoryKind.news,
    this.status = StoryStatus.published,
    this.reach = Reach.local,
    this.editions = const [],
    this.categoryId,
    this.categoryName,
    this.heroUrl,
    this.breaking = false,
    this.authorId,
    this.authorName,
    this.authorAvatarUrl,
    this.authorKind = UserKind.staff,
    this.authorVerified = false,
    this.authorDesignation,
    this.publishedAt,
    this.createdAt,
    this.viewCount = 0,
    this.likeCount = 0,
    this.dislikeCount = 0,
    this.commentCount = 0,
    this.saveCount = 0,
    this.shareCount = 0,
    this.liked = false,
    this.disliked = false,
    this.saved = false,
    this.rejectedReason,
    this.sourceUrl,
    this.locationName,
    this.videoDuration,
    this.pollOptions = const [],
    this.pollVotes,
  });

  final String id;
  final StoryKind kind;
  final StoryStatus status;
  final Reach reach;
  final List<StoryEdition> editions;
  final String? categoryId;
  final String? categoryName;
  final String? heroUrl;
  final bool breaking;
  final String? authorId;
  final String? authorName;
  final String? authorAvatarUrl;
  final UserKind authorKind;
  final bool authorVerified;
  /// Staff role name or "Contributor".
  final String? authorDesignation;
  final DateTime? publishedAt;
  final DateTime? createdAt;
  final int viewCount;
  final int likeCount;
  final int dislikeCount;
  final int commentCount;
  final int saveCount;
  final int shareCount;
  final bool liked;
  final bool disliked;
  final bool saved;
  final String? rejectedReason;
  final String? sourceUrl;
  final String? locationName;

  /// `0:48` style duration for video stories.
  final String? videoDuration;

  /// Poll answers (first one is the reader's pick in the design).
  final List<PollOption> pollOptions;
  final String? pollVotes;

  /// Returns the edition for [language], falling back to English then first.
  StoryEdition? edition(String language) {
    if (editions.isEmpty) return null;
    for (final e in editions) {
      if (e.language == language) return e;
    }
    for (final e in editions) {
      if (e.language == 'en') return e;
    }
    return editions.first;
  }

  String headline([String language = 'en']) =>
      edition(language)?.headline ?? '';
  String body([String language = 'en']) => edition(language)?.body ?? '';

  bool get isStaffAuthored => authorKind == UserKind.staff;

  factory Story.fromJson(Map<String, dynamic> j) {
    final author = _map(j['author']);
    final cat = _map(j['category']);
    final loc = _map(j['location']);
    var editions = _list(j['editions']).map(StoryEdition.fromJson).toList();
    if (editions.isEmpty && j['headline'] != null) {
      editions = [
        StoryEdition(
          language: _str(j['language']) ?? 'en',
          headline: _str(j['headline']) ?? '',
          body: _str(j['body']) ?? '',
        ),
      ];
    }
    final kindStr = '${j['kind']}'.toLowerCase();
    return Story(
      id: _str(j['id']) ?? '',
      kind: StoryKind.values.firstWhere(
        (k) => k.name == kindStr,
        orElse: () => StoryKind.news,
      ),
      status: _status(j['status']),
      reach: Reach.values.firstWhere(
        (r) => r.name == '${j['reach']}'.toLowerCase(),
        orElse: () => Reach.local,
      ),
      editions: editions,
      categoryId: _str(j['categoryId'] ?? cat['id']),
      categoryName: _str(
        j['categoryName'] ??
            cat['name'] ??
            cat['nameEn'] ??
            cat['nameTe'] ??
            cat['nameHi'],
      ),
      heroUrl: _str(j['heroUrl']),
      breaking: j['breaking'] == true,
      authorId: _str(j['authorId'] ?? author['id']),
      authorName: _str(j['authorName'] ?? author['name']),
      authorAvatarUrl: _str(j['authorAvatarUrl'] ?? author['avatarUrl']),
      authorKind: _userKind(author['kind'] ?? j['authorKind'] ?? 'STAFF'),
      authorVerified:
          author['verifiedStaff'] == true || j['authorVerified'] == true,
      authorDesignation: _str(j['authorDesignation'] ?? author['designation']),
      publishedAt: _date(j['publishedAt']),
      createdAt: _date(j['createdAt']),
      viewCount: _int(j['viewCount']),
      likeCount: _int(j['likeCount']),
      dislikeCount: _int(j['dislikeCount']),
      commentCount: _int(j['commentCount']),
      saveCount: _int(j['saveCount']),
      shareCount: _int(j['shareCount']),
      liked: j['liked'] == true,
      disliked: j['disliked'] == true,
      saved: j['saved'] == true,
      rejectedReason: _str(j['rejectedReason']),
      sourceUrl: _str(j['sourceUrl']),
      // Card pin from API (e.g. "Town · District"); no PIN.
      locationName: _str(j['locationName'] ?? loc['shortLabel'] ?? loc['name']),
      videoDuration: _str(j['videoDuration'] ?? j['duration']),
      pollOptions: _list(j['pollOptions'])
          .map((o) => PollOption('${o['label'] ?? ''}', _int(o['percent'])))
          .toList(),
      pollVotes: _str(j['pollVotes']),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'kind': kind.name.toUpperCase(),
    'status': storyStatusToApi(status),
    'reach': reach.name.toUpperCase(),
    'categoryId': categoryId,
    'heroUrl': heroUrl,
    'breaking': breaking,
    'editions': editions.map((e) => e.toJson()).toList(),
  };

  Story copyWith({
    bool? liked,
    bool? disliked,
    bool? saved,
    int? likeCount,
    int? dislikeCount,
    int? commentCount,
    int? saveCount,
  }) =>
      Story(
        id: id,
        kind: kind,
        status: status,
        reach: reach,
        editions: editions,
        categoryId: categoryId,
        categoryName: categoryName,
        heroUrl: heroUrl,
        breaking: breaking,
        authorId: authorId,
        authorName: authorName,
        authorAvatarUrl: authorAvatarUrl,
        authorKind: authorKind,
        authorVerified: authorVerified,
        authorDesignation: authorDesignation,
        publishedAt: publishedAt,
        createdAt: createdAt,
        viewCount: viewCount,
        likeCount: likeCount ?? this.likeCount,
        dislikeCount: dislikeCount ?? this.dislikeCount,
        commentCount: commentCount ?? this.commentCount,
        saveCount: saveCount ?? this.saveCount,
        shareCount: shareCount,
        liked: liked ?? this.liked,
        disliked: disliked ?? this.disliked,
        saved: saved ?? this.saved,
        rejectedReason: rejectedReason,
        sourceUrl: sourceUrl,
        locationName: locationName,
        videoDuration: videoDuration,
        pollOptions: pollOptions,
        pollVotes: pollVotes,
      );
}

enum FeedItemType { story, ad }

/// The five in-feed ad layouts (AdFormats.dc.html).
enum AdFormat { sponsored, video, carousel, local, lead }

/// A product tile in a carousel ad.
class AdTile {
  const AdTile(
    this.name,
    this.price, {
    this.tint = const Color(0xFFFCEFC7),
    this.imageUrl,
    this.url,
  });
  final String name;
  final String price;
  final Color tint;
  final String? imageUrl;
  final String? url;
}

/// One slot in the flip feed: a news [Story] or a full-screen sponsored ad.
/// One page of the continuous flip feed (items + paging cursor).
class FeedPage {
  const FeedPage({
    required this.items,
    required this.page,
    required this.hasMore,
    this.nextPage,
    this.liveAdIds,
  });

  final List<FeedItem> items;
  final int page;
  final bool hasMore;
  final int? nextPage;

  /// All LIVE campaign ids for this feed request (not only ads slotted on this page).
  /// Null when the server omitted the field (older API) — clients fall back to page items.
  final List<String>? liveAdIds;

  factory FeedPage.fromJson(Map<String, dynamic> j) {
    final raw = j['items'] ?? j['data'] ?? const [];
    final list = raw is List ? raw : const [];
    List<String>? liveAdIds;
    if (j.containsKey('liveAdIds')) {
      final rawIds = j['liveAdIds'];
      liveAdIds = [
        for (final e in rawIds is List ? rawIds : const [])
          if (e is String && e.isNotEmpty) e,
      ];
    }
    return FeedPage(
      items: [
        for (final e in list)
          if (e is Map) FeedItem.fromJson(Map<String, dynamic>.from(e)),
      ],
      page: (j['page'] is num) ? (j['page'] as num).toInt() : 1,
      hasMore: j['hasMore'] == true,
      nextPage: j['nextPage'] is num ? (j['nextPage'] as num).toInt() : null,
      liveAdIds: liveAdIds,
    );
  }
}

class FeedItem {
  const FeedItem.story(Story this.story)
    : type = FeedItemType.story,
      id = null,
      adTitle = null,
      adBody = null,
      adImageUrl = null,
      adCtaLabel = null,
      adCtaUrl = null,
      sponsor = null,
      adFormat = AdFormat.sponsored,
      adTint = null,
      adDuration = null,
      adTiles = const [],
      adSubline = null,
      adVideoUrl = null,
      adPhone = null,
      adWhatsapp = null,
      adMapsUrl = null,
      adLeadFields = const [],
      adLeadFieldLabels = const {},
      adLeadRequired = const <String>{},
      adConsentText = null,
      adThankYou = null;

  const FeedItem.ad({
    required String this.id,
    required String this.adTitle,
    this.adBody,
    this.adImageUrl,
    this.adCtaLabel,
    this.adCtaUrl,
    this.sponsor,
    this.adFormat = AdFormat.sponsored,
    this.adTint,
    this.adDuration,
    this.adTiles = const [],
    this.adSubline,
    this.adVideoUrl,
    this.adPhone,
    this.adWhatsapp,
    this.adMapsUrl,
    this.adLeadFields = const [],
    this.adLeadFieldLabels = const {},
    this.adLeadRequired = const <String>{},
    this.adConsentText,
    this.adThankYou,
  }) : type = FeedItemType.ad,
       story = null;

  final FeedItemType type;
  final Story? story;
  final String? id;
  final String? adTitle;
  final String? adBody;
  final String? adImageUrl;
  final String? adCtaLabel;
  final String? adCtaUrl;
  final String? sponsor;
  final AdFormat adFormat;
  final Color? adTint;
  final String? adDuration;
  final List<AdTile> adTiles;

  /// Second line under the sponsor name (e.g. `Sponsored · 1.2 km`).
  final String? adSubline;
  final String? adVideoUrl;
  final String? adPhone;
  final String? adWhatsapp;
  final String? adMapsUrl;
  final List<String> adLeadFields;
  final Map<String, String> adLeadFieldLabels;
  final Set<String> adLeadRequired;
  final String? adConsentText;
  final String? adThankYou;

  bool get isAd => type == FeedItemType.ad;
  String get key => isAd ? 'ad:$id' : 'story:${story?.id ?? id}';

  factory FeedItem.fromJson(Map<String, dynamic> j) {
    final t = '${j['type'] ?? j['itemType'] ?? 'story'}'.toLowerCase();
    if (t == 'ad') {
      // API feed inserts `{ type: "ad", ad: { id, headline, body, … } }`.
      final ad = j['ad'] is Map
          ? Map<String, dynamic>.from(j['ad'] as Map)
          : j;
      final creative = ad['creative'] is Map
          ? Map<String, dynamic>.from(ad['creative'] as Map)
          : const <String, dynamic>{};
      final tilesRaw = ad['tiles'] ?? creative['tiles'] ?? j['tiles'];
      final leadFieldsRaw = ad['leadFields'] ?? creative['fields'];
      return FeedItem.ad(
        id: _str(ad['id'] ?? j['id']) ?? '',
        adTitle:
            _str(ad['headline'] ?? ad['title'] ?? ad['adTitle'] ?? j['title']) ??
                'Sponsored',
        adBody: _str(ad['body'] ?? ad['adBody'] ?? j['body']),
        adImageUrl: _str(
          ad['imageUrl'] ??
              ad['adImageUrl'] ??
              creative['posterUrl'] ??
              j['imageUrl'],
        ),
        adCtaLabel: _str(ad['ctaLabel'] ?? ad['adCtaLabel'] ?? j['ctaLabel']),
        adCtaUrl: _str(ad['ctaUrl'] ?? ad['adCtaUrl'] ?? j['ctaUrl']),
        sponsor: _str(ad['sponsor'] ?? j['sponsor']),
        adFormat: _parseAdFormat(ad['format'] ?? ad['adFormat'] ?? j['format']),
        adDuration: _str(ad['duration'] ?? ad['adDuration'] ?? j['duration']),
        adSubline: _str(ad['subline'] ?? j['subline']),
        adTiles: _list(tilesRaw)
            .map(
              (t) => AdTile(
                '${t['name'] ?? t['title'] ?? ''}',
                '${t['price'] ?? ''}',
                imageUrl: _str(t['imageUrl']),
                url: _str(t['url']),
              ),
            )
            .toList(),
        adVideoUrl: _str(ad['videoUrl'] ?? creative['videoUrl']),
        adPhone: _str(ad['phone'] ?? creative['phone']),
        adWhatsapp: _str(ad['whatsapp'] ?? creative['whatsapp']),
        adMapsUrl: _str(ad['mapsUrl'] ?? creative['mapsUrl']),
        adLeadFields: _parseLeadKeys(leadFieldsRaw),
        adLeadFieldLabels: _parseLeadLabels(leadFieldsRaw),
        adLeadRequired: _parseLeadRequired(leadFieldsRaw),
        adConsentText: _str(ad['consentText'] ?? creative['consentText']),
        adThankYou: _str(ad['thankYou'] ?? creative['thankYou']),
      );
    }
    return FeedItem.story(Story.fromJson(_map(j['story'] ?? j)));
  }

  static AdFormat _parseAdFormat(Object? raw) {
    final s = '${raw ?? 'sponsored'}'.toLowerCase().replaceAll('-', '_');
    if (s.contains('video')) return AdFormat.video;
    if (s.contains('carousel')) return AdFormat.carousel;
    if (s.contains('local')) return AdFormat.local;
    if (s.contains('lead')) return AdFormat.lead;
    return AdFormat.sponsored;
  }

  static String? _leadKey(Object? f) {
    if (f is Map) {
      final key = '${f['key'] ?? f['id'] ?? f['name'] ?? ''}'
          .trim()
          .toLowerCase()
          .replaceAll(RegExp(r'[^a-z0-9_]+'), '_');
      return key.isEmpty ? null : key;
    }
    final key = '$f'.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9_]+'), '_');
    return key.isEmpty ? null : key;
  }

  static List<String> _parseLeadKeys(Object? raw) {
    if (raw is! List) return const ['name', 'phone'];
    final out = <String>[];
    for (final f in raw) {
      final key = _leadKey(f);
      if (key == null || out.contains(key)) continue;
      out.add(key);
      if (out.length >= 8) break;
    }
    return out.isEmpty ? const ['name', 'phone'] : out;
  }

  static Map<String, String> _parseLeadLabels(Object? raw) {
    if (raw is! List) return const {};
    final out = <String, String>{};
    for (final f in raw) {
      if (f is! Map) continue;
      final key = _leadKey(f);
      if (key == null) continue;
      final label = '${f['label'] ?? f['title'] ?? ''}'.trim();
      if (label.isNotEmpty) out[key] = label;
    }
    return out;
  }

  static Set<String> _parseLeadRequired(Object? raw) {
    if (raw is! List) return const <String>{};
    final out = <String>{};
    for (final f in raw) {
      if (f is! Map) continue;
      final key = _leadKey(f);
      if (key == null) continue;
      if (f['required'] == true || f['required'] == 'true') out.add(key);
    }
    return out;
  }

  /// Inserts one ad after every [every] story cards (default token = 4).
  /// Ads are drawn round-robin from [ads]. Returns [stories] as-is when no ads.
  static List<FeedItem> withAds(
    List<Story> stories,
    List<FeedItem> ads, {
    int every = 4,
  }) {
    final out = <FeedItem>[];
    var adIndex = 0;
    for (var i = 0; i < stories.length; i++) {
      out.add(FeedItem.story(stories[i]));
      if (ads.isNotEmpty && (i + 1) % every == 0 && i != stories.length - 1) {
        out.add(ads[adIndex % ads.length]);
        adIndex++;
      }
    }
    return out;
  }
}

/// Desk [AppRelease] row returned by `GET /releases/latest`.
class AppReleaseInfo {
  const AppReleaseInfo({
    required this.platform,
    required this.version,
    required this.buildNumber,
    this.forceUpdate = false,
    this.notes,
    this.storeUrl,
    this.publishedAt,
  });

  final String platform;
  final String version;
  final int buildNumber;
  final bool forceUpdate;
  final String? notes;
  final String? storeUrl;
  final DateTime? publishedAt;

  factory AppReleaseInfo.fromJson(Map<String, dynamic> j) => AppReleaseInfo(
        platform: '${j['platform'] ?? ''}',
        version: '${j['version'] ?? ''}',
        buildNumber: _int(j['buildNumber']),
        forceUpdate: j['forceUpdate'] == true || j['forceUpdate'] == 'true',
        notes: _str(j['notes']),
        storeUrl: _str(j['storeUrl']),
        publishedAt: _date(j['publishedAt']),
      );
}
