import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/models.dart';

/// Persists tokens, the cached user and a few app-level flags.
class AuthStorage {
  AuthStorage._(this._prefs, this._ns);

  final SharedPreferences _prefs;
  final String _ns;

  /// [namespace] separates the reader and reporter apps (`reader`, `reporter`).
  static Future<AuthStorage> open({String namespace = 'infacts'}) async =>
      AuthStorage._(await SharedPreferences.getInstance(), namespace);

  String _k(String k) => '$_ns.$k';

  String? get accessToken => _prefs.getString(_k('accessToken'));
  String? get refreshToken => _prefs.getString(_k('refreshToken'));
  bool get hasSession => accessToken != null;

  Future<void> saveTokens({String? accessToken, String? refreshToken}) async {
    if (accessToken != null) {
      await _prefs.setString(_k('accessToken'), accessToken);
    }
    if (refreshToken != null) {
      await _prefs.setString(_k('refreshToken'), refreshToken);
    }
  }

  User? get user {
    final raw = _prefs.getString(_k('user'));
    if (raw == null) return null;
    try {
      return User.fromJson(Map<String, dynamic>.from(jsonDecode(raw) as Map));
    } catch (_) {
      return null;
    }
  }

  Future<void> saveUser(User user) =>
      _prefs.setString(_k('user'), jsonEncode(user.toJson()));

  /// Removes tokens and cached user (keeps onboarding flags / language).
  Future<void> clear() async {
    await _prefs.remove(_k('accessToken'));
    await _prefs.remove(_k('refreshToken'));
    await _prefs.remove(_k('user'));
  }

  // ---- simple app flags ------------------------------------------------

  String? getString(String key) => _prefs.getString(_k(key));
  Future<void> setString(String key, String value) =>
      _prefs.setString(_k(key), value);
  int? getInt(String key) => _prefs.getInt(_k(key));
  Future<void> setInt(String key, int value) => _prefs.setInt(_k(key), value);
  bool getBool(String key, {bool defaultValue = false}) =>
      _prefs.getBool(_k(key)) ?? defaultValue;
  Future<void> setBool(String key, bool value) =>
      _prefs.setBool(_k(key), value);
  List<String> getStringList(String key) =>
      _prefs.getStringList(_k(key)) ?? const [];
  Future<void> setStringList(String key, List<String> value) =>
      _prefs.setStringList(_k(key), value);
  Future<void> remove(String key) => _prefs.remove(_k(key));

  static const kLanguage = 'language';
  static const kLanguageChosen = 'languageChosen';
  static const kOnboarded = 'onboarded';
  static const kSwipeHintSeen = 'swipeHintSeen';
  static const kDarkMode = 'darkMode';
  static const kTopics = 'topics';
  static const kLocation = 'location';
  static const kLocationId = 'locationId';
}
