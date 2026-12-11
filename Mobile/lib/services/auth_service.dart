import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/user_model.dart';

class AuthService {
  static const String _userKey = 'eltor_coptic_current_user';
  static const String _tokenKey = 'eltor_coptic_token';
  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(),
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );

  static UserModel? _currentUser;
  static String? _token;

  static UserModel? get currentUser => _currentUser;
  static String? get token => _token;

  static bool get isLoggedIn =>
      _currentUser != null && _token != null && _token!.isNotEmpty;

  static Future<String?> _safeRead(String key) async {
    try {
      return await _secureStorage.read(key: key);
    } on PlatformException {
      try {
        await _secureStorage.delete(key: key);
      } catch (_) {}
      return null;
    } catch (_) {
      return null;
    }
  }

  static Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _token = await _safeRead(_tokenKey);
    if (_token == null || _token!.isEmpty) {
      final oldToken = prefs.getString(_tokenKey);
      if (oldToken != null && oldToken.isNotEmpty) {
        try {
          await _secureStorage.write(key: _tokenKey, value: oldToken);
        } catch (_) {}
        _token = oldToken;
      }
    }
    await prefs.remove(_tokenKey);

    var userJson = await _safeRead(_userKey);
    if (userJson == null || userJson.isEmpty) {
      final legacyUserJson = prefs.getString(_userKey);
      if (legacyUserJson != null && legacyUserJson.isNotEmpty) {
        userJson = legacyUserJson;
        try {
          await _secureStorage.write(key: _userKey, value: legacyUserJson);
        } catch (_) {}
      }
    }
    await prefs.remove(_userKey);
    _currentUser = null;

    if (_token != null && _token!.isNotEmpty && userJson != null) {
      try {
        final decoded = jsonDecode(userJson);
        if (decoded is Map) {
          _currentUser = UserModel.fromJson(Map<String, dynamic>.from(decoded));
          try {
            await _secureStorage.write(
              key: _userKey,
              value: jsonEncode(_currentUser!.toSessionCacheJson()),
            );
          } catch (_) {}
        }
      } catch (_) {
        _currentUser = null;
      }
    }

    if (_currentUser == null) {
      try {
        await _secureStorage.delete(key: _userKey);
      } catch (_) {}
    }
  }

  static Future<void> saveSession(UserModel user, String token) async {
    _currentUser = user;
    _token = token;
    final prefs = await SharedPreferences.getInstance();
    try {
      await _secureStorage.write(key: _tokenKey, value: token);
      await _secureStorage.write(
        key: _userKey,
        value: jsonEncode(user.toSessionCacheJson()),
      );
    } catch (_) {}
    await prefs.remove(_tokenKey);
    await prefs.remove(_userKey);
  }

  static Future<void> updateUser(UserModel updatedUser) async {
    _currentUser = updatedUser;
    final prefs = await SharedPreferences.getInstance();
    try {
      await _secureStorage.write(
        key: _userKey,
        value: jsonEncode(updatedUser.toSessionCacheJson()),
      );
    } catch (_) {}
    await prefs.remove(_userKey);
  }

  static Future<void> refreshToken(
    String token, {
    required String previousToken,
  }) async {
    if (token.isEmpty || _token != previousToken) return;

    _token = token;
    try {
      final prefs = await SharedPreferences.getInstance();
      await _secureStorage.write(key: _tokenKey, value: token);
      await prefs.remove(_tokenKey);
    } catch (_) {
      // Keep the renewed token in memory if secure storage is temporarily unavailable.
    }
  }

  static Future<void> logout() async {
    _currentUser = null;
    _token = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_userKey);
    await prefs.remove(_tokenKey);
    try {
      await _secureStorage.delete(key: _tokenKey);
      await _secureStorage.delete(key: _userKey);
    } catch (_) {}
  }
}
