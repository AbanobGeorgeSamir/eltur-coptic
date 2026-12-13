import 'dart:convert';
import 'dart:async';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../models/user_model.dart';
import '../models/attendance_model.dart';
import '../models/confession_model.dart';
import '../models/ministry_post_model.dart';
import '../models/quiz_model.dart';
import '../models/task_model.dart';
import 'auth_service.dart';
import '../utils/roles.dart';

class ApiConnectionException implements Exception {
  final String message;

  const ApiConnectionException(this.message);

  @override
  String toString() => message;
}

class ApiResponseException implements Exception {
  final int statusCode;
  final String message;

  const ApiResponseException(this.statusCode, this.message);

  @override
  String toString() => message;
}

class ApiService {
  static String _newRequestId() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes
        .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  // Reuse connections across requests made by different screens.
  static http.Client _client = http.Client();
  static const String _productionBaseUrl =
      'https://eltur-coptic-api-server.vercel.app/api';
  static const int _legacyMediaFallbackLimit = 5 * 1024 * 1024;
  static const String _configuredBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
  );
  static const String _apiUrlKey = 'eltor_coptic_api_base_url';
  static const String _pushFidKey = 'eltor_coptic_push_fid';
  static String? _runtimeBaseUrl;
  static String? _sessionBaseUrl;
  static Future<void> Function()? onUnauthorized;
  static bool suppressUnauthorizedCallback = false;
  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(resetOnError: true),
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );

  static void setHttpClientForTesting(http.Client? client) {
    final previous = _client;
    _client = client ?? http.Client();
    previous.close();
  }

  static String get baseUrl {
    final configured =
        (_sessionBaseUrl ?? _runtimeBaseUrl ?? _configuredBaseUrl).trim();
    if (configured.isEmpty) return _productionBaseUrl;
    try {
      return normalizeBaseUrl(configured);
    } on FormatException {
      return _productionBaseUrl;
    }
  }

  static Future<void> init() async {
    final preferences = await SharedPreferences.getInstance();
    _runtimeBaseUrl = preferences.getString(_apiUrlKey);
    if (_runtimeBaseUrl != null) {
      try {
        _runtimeBaseUrl = normalizeBaseUrl(_runtimeBaseUrl!);
      } on FormatException {
        _runtimeBaseUrl = null;
        await preferences.remove(_apiUrlKey);
      }
    }
  }

  static Future<void> configureBaseUrl(String value) async {
    final normalized = normalizeBaseUrl(value);
    final preferences = await SharedPreferences.getInstance();
    _runtimeBaseUrl = normalized;
    _sessionBaseUrl = normalized;
    await preferences.setString(_apiUrlKey, normalized);
  }

  static String normalizeBaseUrl(String value) {
    var normalized = value.trim().replaceFirst(RegExp(r'/+$'), '');
    final uri = Uri.tryParse(normalized);
    if (uri == null ||
        !['http', 'https'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment) {
      throw const FormatException(
        'أدخل رابط خادم صالحاً يبدأ بـ http:// أو https://.',
      );
    }
    final path = uri.path.replaceFirst(RegExp(r'/+$'), '');
    if (path.isNotEmpty && path != '/api') {
      throw const FormatException('رابط الخادم يجب أن ينتهي بـ /api.');
    }
    final configuredUri = Uri.tryParse(_configuredBaseUrl.trim());
    final trustedProductionOrigins = <String>{
      Uri.parse(_productionBaseUrl).origin,
      if (configuredUri != null && configuredUri.scheme == 'https')
        configuredUri.origin,
    };
    final isTrustedProduction =
        uri.scheme == 'https' && trustedProductionOrigins.contains(uri.origin);
    final isPrivateDevelopmentHost = _isPrivateDevelopmentHost(uri.host);
    final isTrustedDevelopment =
        kDebugMode && uri.scheme == 'http' && isPrivateDevelopmentHost;
    if (!isTrustedProduction && !isTrustedDevelopment) {
      throw const FormatException(
        'لأمان حسابك، استخدم خادم الكنيسة الآمن عبر HTTPS.',
      );
    }
    if (!uri.path.endsWith('/api')) normalized = '$normalized/api';
    return normalized;
  }

  static bool _isPrivateDevelopmentHost(String host) {
    if (host == 'localhost' || host == '::1' || host == '127.0.0.1') {
      return true;
    }
    final parts = host.split('.').map(int.tryParse).toList();
    if (parts.length != 4 ||
        parts.any((part) => part == null || part < 0 || part > 255)) {
      return false;
    }
    final first = parts[0]!;
    final second = parts[1]!;
    return first == 10 ||
        first == 127 ||
        (first == 192 && second == 168) ||
        (first == 172 && second >= 16 && second <= 31);
  }

  static Future<Map<String, dynamic>> checkHealth() async {
    final candidates = <String>{baseUrl};
    final configured = _configuredBaseUrl.trim();
    if (configured.isNotEmpty) {
      try {
        candidates.add(normalizeBaseUrl(configured));
      } catch (_) {}
    }

    Object? lastError;
    Map<String, dynamic>? lastResponse;
    for (final candidate in candidates) {
      try {
        final response = await checkHealthAt(candidate);
        if (response['status'] == 'ok') {
          if (candidate != baseUrl) await configureBaseUrl(candidate);
          return response;
        }
        lastResponse = response;
      } catch (error) {
        lastError = error;
      }
    }

    if (lastResponse != null) return lastResponse;
    if (lastError != null) throw lastError;
    throw const ApiConnectionException('لم يتم إعداد عنوان الخادم.');
  }

  static Future<Map<String, dynamic>> checkHealthAt(String value) async {
    final candidate = normalizeBaseUrl(value);
    return _asMap(
      await _request(
        'GET',
        '/health',
        authenticated: false,
        baseUrlOverride: candidate,
        timeout: const Duration(seconds: 5),
      ),
    );
  }

  static Future<dynamic> _request(
    String method,
    String endpoint, {
    Map<String, dynamic>? body,
    bool authenticated = true,
    String? baseUrlOverride,
    Duration timeout = const Duration(seconds: 20),
    bool allowRetry = true,
  }) async {
    final headers = <String, String>{'Accept': 'application/json'};
    if (body != null) headers['Content-Type'] = 'application/json';
    final token = AuthService.token;
    if (authenticated && token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }

    final requestBaseUrl = baseUrlOverride ?? baseUrl;
    final uri = Uri.parse('$requestBaseUrl$endpoint');
    final isRetryableGet = allowRetry && method.toUpperCase() == 'GET';
    final maxAttempts = isRetryableGet ? 3 : 1;
    late http.Response response;
    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      final request = http.Request(method, uri)
        ..followRedirects = false
        ..headers.addAll(headers);
      if (body != null) request.body = jsonEncode(body);
      try {
        final deadline = DateTime.now().add(timeout);
        final streamedResponse = await _client.send(request).timeout(timeout);
        final remaining = deadline.difference(DateTime.now());
        if (remaining <= Duration.zero) {
          unawaited(streamedResponse.stream.drain<void>().catchError((_) {}));
          throw TimeoutException('Request body timed out');
        }
        response = await http.Response.fromStream(
          streamedResponse,
        ).timeout(remaining);
        if (isRetryableGet &&
            attempt < maxAttempts &&
            (response.statusCode == 502 ||
                response.statusCode == 503 ||
                response.statusCode == 504)) {
          await Future<void>.delayed(Duration(milliseconds: 300 * attempt));
          continue;
        }
        break;
      } on TimeoutException {
        if (isRetryableGet && attempt < maxAttempts) {
          await Future<void>.delayed(Duration(milliseconds: 300 * attempt));
          continue;
        }
        throw const ApiConnectionException(
          'انتهت مهلة الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مجدداً.',
        );
      } on http.ClientException {
        if (isRetryableGet && attempt < maxAttempts) {
          await Future<void>.delayed(Duration(milliseconds: 300 * attempt));
          continue;
        }
        throw const ApiConnectionException(
          'تعذر الوصول إلى الخادم. تحقق من اتصال الإنترنت وحاول مجدداً.',
        );
      } catch (error) {
        if (kDebugMode) {
          debugPrint('HTTP request error: $error');
        }
        throw const ApiConnectionException(
          'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.',
        );
      }
    }

    final renewedToken = response.headers['x-session-token'];
    if (authenticated && token != null && renewedToken != null && response.statusCode >= 200 && response.statusCode < 300) {
      await AuthService.refreshToken(renewedToken, previousToken: token);
    }

    dynamic decoded;
    var parseError = false;
    if (response.body.isNotEmpty) {
      try {
        decoded = jsonDecode(response.body);
      } on FormatException {
        parseError = true;
      }
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (response.statusCode == 401 &&
          authenticated &&
          !suppressUnauthorizedCallback &&
          endpoint != '/auth/login' && endpoint != '/auth/register' && endpoint != '/auth/logout') {
        final handler = onUnauthorized;
        if (handler != null) {
          unawaited(handler());
        }
      }
      final message = decoded is Map<String, dynamic> ? decoded['message'] : null;
      throw ApiResponseException(
        response.statusCode,
        message?.toString() ?? 'تعذر إكمال الطلب (${response.statusCode}).',
      );
    }
    if (parseError) {
      throw ApiResponseException(response.statusCode, 'استجابة الخادم غير صالحة.');
    }
    return decoded;
  }

  static Map<String, dynamic> _asMap(dynamic value) {
    if (value is Map<String, dynamic>) return Map<String, dynamic>.from(value);
    throw const FormatException('استجابة الخادم غير صالحة.');
  }

  static List<Map<String, dynamic>> _asMapList(dynamic value) {
    return _dataList(
      value,
    ).whereType<Map<String, dynamic>>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  static List<dynamic> _dataList(dynamic response) {
    if (response is Map<String, dynamic> && response['data'] is List) {
      return response['data'] as List<dynamic>;
    }
    if (response is List) return response;
    return [];
  }

  static Future<Map<String, dynamic>?> getFeaturedVerse() async {
    final response = await _request(
      'GET',
      '/featured-verse',
      authenticated: false,
    );
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return Map<String, dynamic>.from(response['data'] as Map<String, dynamic>);
    }
    return null;
  }

  static Future<Map<String, dynamic>?> getDailyReading() async {
    final response = await _request('GET', '/daily-reading');
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return Map<String, dynamic>.from(response['data'] as Map<String, dynamic>);
    }
    return null;
  }

  static Future<Map<String, dynamic>> updateDailyReading({
    required String bookId,
    required String bookName,
    required int chapter,
    required int startVerse,
    required int endVerse,
    required String reference,
    required String text,
  }) async => _asMap(
    await _request(
      'PUT',
      '/daily-reading',
      body: {
        'bookId': bookId,
        'bookName': bookName,
        'chapter': chapter,
        'startVerse': startVerse,
        'endVerse': endVerse,
        'reference': reference,
        'text': text,
      },
    ),
  );

  static Future<Map<String, dynamic>> updateFeaturedVerse({
    required String text,
    required String reference,
  }) async => _asMap(
    await _request(
      'PUT',
      '/featured-verse',
      body: {
        'text': text,
        'reference': reference,
        'requestId': _newRequestId(),
      },
    ),
  );

  static Future<List<Map<String, dynamic>>> getNotifications() async =>
      _asMapList(await _request('GET', '/notifications'));

  static Future<bool> getVerseUpdatePreference() async {
    final response = await _request('GET', '/notification-preferences');
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return (response['data'] as Map<String, dynamic>)['verseUpdates'] != false;
    }
    return true;
  }

  static Future<bool> setVerseUpdatePreference(bool enabled) async {
    final response = await _request(
      'PATCH',
      '/notification-preferences',
      body: {'verseUpdates': enabled},
    );
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return (response['data'] as Map<String, dynamic>)['verseUpdates'] != false;
    }
    return enabled;
  }

  static Future<String?> _readSecurePushKey(String key) async {
    try {
      final value = await _secureStorage.read(key: key);
      if (value != null && value.isNotEmpty) return value;
    } on PlatformException {
      return null;
    }
    final preferences = await SharedPreferences.getInstance();
    final legacy = preferences.getString(key);
    if (legacy != null && legacy.isNotEmpty) {
      try {
        await _secureStorage.write(key: key, value: legacy);
        await preferences.remove(key);
      } catch (_) {}
    }
    return legacy;
  }

  static Future<void> registerPushFid(String fid) async {
    await _request('POST', '/push-fid', body: {'fid': fid});
    try {
      await _secureStorage.write(key: _pushFidKey, value: fid);
    } catch (_) {}
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove(_pushFidKey);
  }

  static Future<void> unregisterPushFid(String fid) async {
    await _request('DELETE', '/push-fid', body: {'fid': fid});
    try {
      if (await _secureStorage.read(key: _pushFidKey) == fid) {
        await _secureStorage.delete(key: _pushFidKey);
      }
    } catch (_) {}
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove(_pushFidKey);
  }

  static Future<void> deleteAccount(String password) async {
    await _request('DELETE', '/users/me', body: {'password': password});
  }

  static Future<void> logout() async {
    final previousSuppress = suppressUnauthorizedCallback;
    suppressUnauthorizedCallback = true;
    try {
      final pushFid = await _readSecurePushKey(_pushFidKey);
      if (pushFid != null && pushFid.isNotEmpty) {
        try {
          await unregisterPushFid(pushFid);
        } catch (_) {
          // Continue logout even when the notification API is unreachable.
        }
      }
      await _request(
        'POST',
        '/auth/logout',
        body: {},
        timeout: const Duration(seconds: 4),
        allowRetry: false,
      );
    } catch (_) {
      // Clear the local session even if the server cannot be reached.
    } finally {
      suppressUnauthorizedCallback = previousSuppress;
      await AuthService.logout();
    }
  }

  static Future<Map<String, dynamic>> login(
    String username,
    String password,
  ) async {
    final result = await _request(
      'POST',
      '/auth/login',
      body: {'username': username.trim(), 'password': password},
      authenticated: false,
    );
    return _asMap(result);
  }

  static Future<Map<String, dynamic>> getCurrentUser({
    Duration timeout = const Duration(seconds: 5),
  }) async {
    final result = await _request('GET', '/auth/me', timeout: timeout);
    if (result is! Map<String, dynamic> || result['user'] is! Map<String, dynamic>) {
      throw Exception('لم يرجع الخادم بيانات الحساب بصورة صحيحة.');
    }
    return Map<String, dynamic>.from(result['user'] as Map<String, dynamic>);
  }

  static Future<Map<String, dynamic>> register(
    Map<String, dynamic> userData,
  ) async {
    return _asMap(
      await _request(
        'POST',
        '/auth/register',
        body: userData,
        authenticated: false,
      ),
    );
  }

  static Future<List<Map<String, dynamic>>> getMeetingGroups(
    String grade,
  ) async {
    final response = await _request(
      'GET',
      '/meeting-groups?grade=${Uri.encodeQueryComponent(grade)}',
      authenticated: false,
    );
    return _dataList(
      response,
    ).whereType<Map<String, dynamic>>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  static Future<List<Map<String, dynamic>>> getAdminMeetingGroups(
    String grade, {
    bool includeInactive = true,
  }) async {
    final response = await _request(
      'GET',
      '/admin/meeting-groups?grade=${Uri.encodeQueryComponent(grade)}'
          '${includeInactive ? '&includeInactive=1' : ''}',
    );
    return _dataList(
      response,
    ).whereType<Map<String, dynamic>>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  static Future<void> createMeetingGroup({
    required String grade,
    required String name,
  }) async {
    await _request(
      'POST',
      '/admin/meeting-groups',
      body: {'grade': grade, 'name': name},
    );
  }

  static Future<void> updateMeetingGroup(
    String id, {
    String? name,
    bool? isActive,
  }) async {
    await _request(
      'PATCH',
      '/admin/meeting-groups/${Uri.encodeComponent(id)}',
      body: {
        if (name case final String value) 'name': value,
        if (isActive case final bool value) 'isActive': value,
      },
    );
  }

  static Future<Map<String, dynamic>> mergeMeetingGroup(
    String sourceId,
    String targetId,
  ) async {
    final response = await _request(
      'POST',
      '/admin/meeting-groups/${Uri.encodeComponent(sourceId)}/merge',
      body: {'targetId': targetId},
    );
    return response is Map<String, dynamic>
        ? Map<String, dynamic>.from(response)
        : <String, dynamic>{};
  }

  static Future<List<Map<String, dynamic>>> getAdministrators() async =>
      _dataList(await _request('GET', '/administrators'))
          .whereType<Map<String, dynamic>>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList();

  static Future<Map<String, dynamic>> searchAdministratorCandidates(
    String query, {
    int offset = 0,
  }) async {
    final response = await _request(
      'GET',
      '/administrator-candidates?q=${Uri.encodeQueryComponent(query)}&offset=$offset',
    );
    if (response is! Map<String, dynamic>) {
      return {'data': <Map<String, dynamic>>[], 'hasMore': false};
    }
    return {
      'data': _dataList(response)
          .whereType<Map<String, dynamic>>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList(),
      'hasMore': response['hasMore'] == true,
    };
  }

  static Future<void> createAdministrator(
    Map<String, dynamic> administrator,
  ) async {
    await _request('POST', '/administrators', body: administrator);
  }

  static Future<void> updateAdministrator(
    String id,
    Map<String, dynamic> updates,
  ) async {
    await _request(
      'PATCH',
      '/administrators/${Uri.encodeComponent(id)}',
      body: updates,
    );
  }

  static Future<void> deleteAdministrator(String id) async {
    await _request('DELETE', '/administrators/${Uri.encodeComponent(id)}');
  }

  static Future<List<UserModel>> getUsers({
    String? role,
    String? assignedAdmin,
  }) async {
    dynamic response;
    final currentUser = AuthService.currentUser;
    if (currentUser?.role == 'parent') {
      final children = (await getParentDashboard())
          .whereType<Map<String, dynamic>>()
          .map((item) => item['student'])
          .whereType<Map<String, dynamic>>()
          .map((item) => UserModel.fromJson(Map<String, dynamic>.from(item)))
          .toList();
      return _uniqueUsers(
        children.where((user) => role == null || role == 'student'),
      );
    }
    if (!isAdminRole(currentUser?.role) ||
        (role != null && role != 'student')) {
      return [];
    }
    response = await _request('GET', '/students');
    var users = _asMapList(response)
        .map(UserModel.fromJson)
        .toList();
    if (assignedAdmin != null && assignedAdmin.isNotEmpty) {
      users = users
          .where((user) => user.assignedAdmin == assignedAdmin)
          .toList();
    }
    return _uniqueUsers(users);
  }

  static List<UserModel> _uniqueUsers(Iterable<UserModel> users) {
    final byId = <String, UserModel>{};
    for (final user in users) {
      if (user.id.isNotEmpty) byId.putIfAbsent(user.id, () => user);
    }
    return byId.values.toList();
  }

  static Future<List<UserModel>> getUnassignedStudents() async {
    if (!isAdminRole(AuthService.currentUser?.role)) return [];
    return _asMapList(await _request('GET', '/students/unassigned'))
        .map(UserModel.fromJson)
        .toList();
  }

  static Future<List<Map<String, dynamic>>> getPendingParentApprovals() async =>
      _dataList(await _request('GET', '/parents/pending'))
          .whereType<Map<String, dynamic>>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList();

  static Future<void> approveParent(String parentId, String studentId) async {
    await _request(
      'POST',
      '/parents/${Uri.encodeComponent(parentId)}/approve',
      body: {'studentId': studentId},
    );
  }

  static Future<List<Map<String, dynamic>>> getParentDashboard() async {
    final response = await _request('GET', '/parents/dashboard');
    return _dataList(
      response,
    ).whereType<Map<String, dynamic>>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  static Future<UserModel?> updateUser(
    String id,
    Map<String, dynamic> updates,
  ) async {
    final currentUser = AuthService.currentUser;
    final isSelf = currentUser?.id == id;
    final endpoint = isSelf ? '/users/me' : '/students/${Uri.encodeComponent(id)}';
    if (!isSelf && !isAdminRole(currentUser?.role)) {
      throw Exception('لا يمكن تعديل بيانات حساب آخر.');
    }
    final response = await _request('PATCH', endpoint, body: updates);
    if (response is! Map<String, dynamic> || response['user'] is! Map<String, dynamic>) return null;
    return UserModel.fromJson(Map<String, dynamic>.from(response['user'] as Map<String, dynamic>));
  }

  static Future<UserModel?> assignStudent(
    String id, {
    String? meetingGroup,
  }) async {
    final response = await _request(
      'POST',
      '/students/${Uri.encodeComponent(id)}/assign',
      body: {
        if (meetingGroup != null && meetingGroup.isNotEmpty)
          'meetingGroup': meetingGroup,
      },
    );
    if (response is! Map<String, dynamic> || response['user'] is! Map<String, dynamic>) return null;
    return UserModel.fromJson(Map<String, dynamic>.from(response['user'] as Map<String, dynamic>));
  }

  static Future<void> rejectStudent(String id) async {
    await _request(
      'POST',
      '/students/${Uri.encodeComponent(id)}/reject',
      body: const {},
    );
  }

  static Future<bool> recordAttendance({
    required String studentId,
    required String date,
    required String status,
    String note = '',
    String service = 'إعدادي خدمة',
  }) async {
    await _request(
      'POST',
      '/attendance',
      body: {
        'studentId': studentId,
        'date': date,
        'service': service.trim().isEmpty ? 'إعدادي خدمة' : service.trim(),
        'status': status,
        'note': note,
      },
    );
    return true;
  }

  static Future<List<AttendanceModel>> getAttendanceRecords({
    int page = 1,
    int limit = 200,
  }) async {
    return _asMapList(
      await _request('GET', '/attendance?page=$page&limit=$limit'),
    ).map(AttendanceModel.fromJson).toList();
  }

  static Future<Map<String, dynamic>> getAttendanceSummary() async {
    final response = await _request('GET', '/attendance/summary');
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return Map<String, dynamic>.from(response['data'] as Map<String, dynamic>);
    }
    return {'overall': null, 'students': <dynamic>[]};
  }

  static Future<List<AttendanceModel>> getStudentAttendance(
    String studentId,
  ) async {
    final query = Uri.encodeQueryComponent(studentId);
    return _asMapList(await _request('GET', '/attendance?studentId=$query'))
        .map(AttendanceModel.fromJson)
        .where((record) => record.studentId == studentId)
        .toList();
  }

  static Future<bool> recordConfession({
    required String studentId,
    required String date,
    String note = '',
  }) async {
    await _request(
      'POST',
      '/confessions',
      body: {'studentId': studentId, 'date': date, 'note': note},
    );
    return true;
  }

  static Future<List<ConfessionModel>> getConfessions() async {
    final records =
        _asMapList(await _request('GET', '/confessions'))
            .map(ConfessionModel.fromJson)
            .toList()
          ..sort((a, b) => b.date.compareTo(a.date));
    return records;
  }

  static Future<bool> updateConfession({
    required String id,
    required String date,
    required String note,
  }) async {
    await _request(
      'PATCH',
      '/confessions/${Uri.encodeComponent(id)}',
      body: {'date': date, 'note': note},
    );
    return true;
  }

  static Future<ConfessionModel?> getLastConfession(String studentId) async {
    final query = Uri.encodeQueryComponent(studentId);
    final records =
        _asMapList(await _request('GET', '/confessions?studentId=$query'))
            .map(ConfessionModel.fromJson)
            .where((record) => record.studentId == studentId)
            .toList()
          ..sort((a, b) => b.date.compareTo(a.date));
    return records.isEmpty ? null : records.first;
  }

  static Future<List<MinistryPostModel>> getPosts({
    String? type,
    bool includeUnpublished = false,
  }) async {
    final parameters = <String, String>{
      if (type != null && type.isNotEmpty) 'type': type,
      if (includeUnpublished) 'includeUnpublished': '1',
    };
    final query = parameters.isEmpty
        ? ''
        : '?${Uri(queryParameters: parameters).query}';
    return _asMapList(await _request('GET', '/ministry/posts$query'))
        .map(MinistryPostModel.fromJson)
        .toList();
  }

  static Future<Map<String, dynamic>> getContact() async {
    return _asMap(await _request('GET', '/contact', authenticated: false));
  }

  static Future<bool> createPost(Map<String, dynamic> postData) async {
    final payload = Map<String, dynamic>.from(postData)..remove('admin');
    if (payload['eventAt'] == '') payload.remove('eventAt');
    await _request('POST', '/ministry/posts', body: payload);
    return true;
  }

  static Future<bool> updatePost(
    String id,
    Map<String, dynamic> postData,
  ) async {
    final payload = Map<String, dynamic>.from(postData)..remove('admin');
    if (payload['eventAt'] == '') payload.remove('eventAt');
    await _request(
      'PATCH',
      '/ministry/posts/${Uri.encodeComponent(id)}',
      body: payload,
    );
    return true;
  }

  static Future<bool> deletePost(String id) async {
    await _request('DELETE', '/ministry/posts/${Uri.encodeComponent(id)}');
    return true;
  }

  static Future<List<Map<String, dynamic>>> getTripRegistrations() async =>
      _asMapList(await _request('GET', '/trip-registrations'));

  static Future<bool> registerForTrip(String tripId) async {
    await _request(
      'POST',
      '/trips/${Uri.encodeComponent(tripId)}/register',
      body: {},
    );
    return true;
  }

  static Future<void> updateTripPayment(
    String registrationId,
    double amountPaid,
  ) async {
    await _request(
      'PATCH',
      '/trip-registrations/${Uri.encodeComponent(registrationId)}/payment',
      body: {'amountPaid': amountPaid},
    );
  }

  static Future<void> deleteTripRegistration(String registrationId) async {
    await _request(
      'DELETE',
      '/trip-registrations/${Uri.encodeComponent(registrationId)}',
    );
  }

  static Future<String> uploadImage({
    required List<int> bytes,
    required String filename,
  }) async {
    if (bytes.isEmpty || bytes.length > _legacyMediaFallbackLimit) {
      throw Exception('يجب ألا يتجاوز حجم الصورة 5 ميجابايت.');
    }
    return uploadMediaStream(
      bytes: Stream<List<int>>.value(bytes),
      contentLength: bytes.length,
      filename: filename,
    );
  }

  static Future<String> uploadMedia({
    required List<int> bytes,
    required String filename,
  }) async {
    if (bytes.isEmpty || bytes.length > _legacyMediaFallbackLimit) {
      throw Exception('يجب ألا يتجاوز حجم الملف 5 ميجابايت.');
    }
    return uploadMediaStream(
      bytes: Stream<List<int>>.value(bytes),
      contentLength: bytes.length,
      filename: filename,
    );
  }

  static Future<String> uploadMediaStream({
    required Stream<List<int>> bytes,
    required int contentLength,
    required String filename,
  }) async {
    if (contentLength <= 0) {
      throw Exception('اختر ملفاً غير فارغ.');
    }

    final extension = filename.split('.').last.toLowerCase();
    const contentTypes = <String, String>{
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'webp': 'image/webp',
      'gif': 'image/gif',
      'pdf': 'application/pdf',
    };
    final contentType = contentTypes[extension];
    if (contentType == null) {
      throw Exception('اختر ملفاً بصيغة JPEG أو PNG أو WebP أو GIF أو PDF.');
    }

    dynamic sessionResponse;
    try {
      sessionResponse = await _request(
        'POST',
        '/media/upload-session',
        body: {'filename': filename, 'contentType': contentType},
        timeout: const Duration(seconds: 30),
      );
    } on ApiResponseException catch (error) {
      final blobStoreNotConnected =
          error.statusCode == 503 &&
          error.message.toLowerCase().contains('connect a vercel blob store');
      if (!blobStoreNotConnected) rethrow;
      if (contentLength > _legacyMediaFallbackLimit) {
        throw const ApiResponseException(
          503,
          'يرجى تفعيل التخزين السحابي لرفع ملفات أكبر من 5 ميجابايت.',
        );
      }

      final fileBytes = <int>[];
      await for (final chunk in bytes) {
        fileBytes.addAll(chunk);
        if (fileBytes.length > _legacyMediaFallbackLimit) {
          throw const ApiResponseException(
            413,
            'يجب ألا يتجاوز حجم الملف 5 ميجابايت حالياً.',
          );
        }
      }
      if (fileBytes.length != contentLength) {
        throw Exception('تعذر قراءة الملف المحدد بالكامل.');
      }
      return _uploadMediaToDatabase(fileBytes, filename);
    }
    if (sessionResponse is! Map<String, dynamic> || sessionResponse['data'] is! Map<String, dynamic>) {
      throw Exception('تعذر بدء رفع الملف.');
    }
    final session = Map<String, dynamic>.from(sessionResponse['data'] as Map<String, dynamic>);
    final sessionId = session['id']?.toString() ?? '';
    final uploadUri = Uri.tryParse(session['uploadUrl']?.toString() ?? '');
    final uploadHost = uploadUri?.host.toLowerCase() ?? '';
    final isAllowedUploadHost =
        uploadHost.isNotEmpty &&
        !uploadHost.contains(':') &&
        !RegExp(r'^(\d{1,3}\.){3}\d{1,3}$').hasMatch(uploadHost) &&
        !_isPrivateDevelopmentHost(uploadHost) &&
        (uploadHost == 'eltur-coptic-api-server.vercel.app' ||
            uploadHost.endsWith('.vercel-storage.com'));
    if (sessionId.isEmpty ||
        uploadUri == null ||
        uploadUri.scheme != 'https' ||
        !isAllowedUploadHost ||
        uploadUri.userInfo.isNotEmpty) {
      throw Exception('عنوان رفع الملف غير صالح.');
    }

    final uploadRequest = http.StreamedRequest('PUT', uploadUri)
      ..followRedirects = false
      ..contentLength = contentLength
      ..headers['Content-Type'] = contentType;
    final uploadResponseFuture = _client
        .send(uploadRequest)
        .timeout(const Duration(minutes: 10));
    try {
      await uploadRequest.sink.addStream(bytes);
    } catch (_) {
      unawaited(uploadResponseFuture.then((_) {}, onError: (_) {}));
      throw Exception('تعذر رفع الملف. يرجى المحاولة مرة أخرى.');
    } finally {
      await uploadRequest.sink.close();
    }
    final uploadResponse = await http.Response.fromStream(
      await uploadResponseFuture,
    ).timeout(const Duration(minutes: 10));
    if (uploadResponse.statusCode < 200 || uploadResponse.statusCode >= 300) {
      throw ApiResponseException(
        uploadResponse.statusCode,
        'فشل رفع الملف. يرجى المحاولة مرة أخرى.',
      );
    }

    dynamic uploaded;
    try {
      uploaded = jsonDecode(uploadResponse.body);
    } on FormatException {
      throw Exception('تعذر التحقق من الملف المرفوع.');
    }
    final blobUrl = uploaded is Map<String, dynamic> ? uploaded['url']?.toString() ?? '' : '';
    if (blobUrl.isEmpty) {
      throw Exception('تعذر التحقق من الملف المرفوع.');
    }

    final completedResponse = await _request(
      'POST',
      '/media/${Uri.encodeComponent(sessionId)}/complete',
      body: {'blobUrl': blobUrl},
      timeout: const Duration(seconds: 60),
    );
    if (completedResponse is Map<String, dynamic> && completedResponse['data'] is Map<String, dynamic>) {
      return _uploadedMediaUrl(
        Map<String, dynamic>.from(completedResponse['data'] as Map<String, dynamic>),
      );
    }
    throw Exception('تعذر إكمال رفع الملف.');
  }

  static Future<String> _uploadMediaToDatabase(
    List<int> bytes,
    String filename,
  ) async {
    final response = await _request(
      'POST',
      '/media',
      body: {'data': base64Encode(bytes), 'filename': filename},
      timeout: const Duration(seconds: 60),
    );
    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic> &&
        response['data']['id'] != null) {
      return _uploadedMediaUrl(
        Map<String, dynamic>.from(response['data'] as Map<String, dynamic>),
      );
    }
    throw Exception('تعذر رفع الملف المحدد.');
  }


  static bool isProtectedMediaUrl(String url) {
    final uri = Uri.tryParse(url.trim());
    if (uri == null || !['http', 'https'].contains(uri.scheme) || uri.host.isEmpty) {
      return false;
    }
    final activeOrigin = Uri.tryParse(baseUrl)?.origin;
    final prodOrigin = Uri.parse(_productionBaseUrl).origin;
    final isTrustedOrigin = uri.origin == activeOrigin || uri.origin == prodOrigin;
    if (!isTrustedOrigin) return false;
    return RegExp(r'(?:^|/)media/[a-f\d]{24}/?
    final storedUrl = data['url']?.toString().trim() ?? '';
    if (storedUrl.isNotEmpty) {
      final uri = Uri.tryParse(storedUrl);
      if (uri != null &&
          uri.host.isNotEmpty &&
          (uri.scheme == 'https' || (kDebugMode && uri.scheme == 'http'))) {
        return storedUrl;
      }
    }
    return '$baseUrl/media/${Uri.encodeComponent(data['id'].toString())}';
  }

  static Future<List<QuizModel>> getQuizzes() async {
    return _asMapList(await _request('GET', '/quizzes'))
        .map(QuizModel.fromJson)
        .toList();
  }

  static Future<Map<String, dynamic>> submitQuizAttempt(
    String quizId,
    List<int> answers,
  ) async {
    final response = await _request(
      'POST',
      '/quizzes/${Uri.encodeComponent(quizId)}/submit',
      body: {'answers': answers},
    );
    final result = response is Map<String, dynamic> && response['result'] is Map<String, dynamic>
        ? Map<String, dynamic>.from(response['result'] as Map<String, dynamic>)
        : <String, dynamic>{};
    return {...result, 'message': response is Map<String, dynamic> ? response['message'] : null};
  }

  static Future<List<QuizAttemptModel>> getStudentQuizAttempts(
    String studentId,
  ) async {
    if (AuthService.currentUser?.id != studentId) return [];
    return _asMapList(await _request('GET', '/quiz-attempts'))
        .map(QuizAttemptModel.fromJson)
        .toList();
  }

  static Future<List<Map<String, dynamic>>> getParentQuizAttempts() async =>
      _asMapList(await _request('GET', '/parents/quiz-attempts'));

  static Future<List<QuizResultModel>> getQuizResults(String quizId) async {
    return _asMapList(
          await _request(
            'GET',
            '/quizzes/${Uri.encodeComponent(quizId)}/results',
          ),
        )
        .map(QuizResultModel.fromJson)
        .toList();
  }

  static Future<bool> createQuiz(Map<String, dynamic> quizData) async {
    final payload = Map<String, dynamic>.from(quizData)..remove('admin');
    payload['questions'] = (payload['questions'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map((question) {
      final item = Map<String, dynamic>.from(question);
      return {
        'prompt': item['prompt'] ?? item['questionText'] ?? '',
        'options': item['options'] ?? <String>[],
        'answerIndex': item['answerIndex'] ?? item['correctAnswerIndex'] ?? 0,
      };
    }).toList();
    await _request('POST', '/quizzes', body: payload);
    return true;
  }

  static Future<List<TaskModel>> getStudentTasks(String studentId) async {
    final currentUser = AuthService.currentUser;
    final tasks = _asMapList(await _request('GET', '/tasks'))
        .map(TaskModel.fromJson)
        .toList();
    if (isAdminRole(currentUser?.role) || currentUser?.role == 'parent') {
      return tasks;
    }
    return tasks.where((task) => task.studentId == studentId).toList();
  }

  static Future<bool> createTask(Map<String, dynamic> taskData) async {
    final assignToGroup = taskData['assignToGroup'] == true;
    final studentIds = taskData['studentIds'] is List
        ? List<String>.from(taskData['studentIds'] as List)
        : [
            taskData['student']?.toString() ?? '',
          ].where((id) => id.isNotEmpty).toList();
    final payload = <String, dynamic>{
      'title': taskData['title'],
      'description': taskData['description'] ?? '',
      'assignToGroup': assignToGroup,
      'studentIds': assignToGroup ? <String>[] : studentIds,
      if (taskData['dueAt'] != null && taskData['dueAt'] != '')
        'dueAt': taskData['dueAt'],
      if (taskData['grade'] != null) 'grade': taskData['grade'],
      if (taskData['meetingGroup'] != null)
        'meetingGroup': taskData['meetingGroup'],
    };
    await _request('POST', '/tasks', body: payload);
    return true;
  }

  static Future<bool> toggleTaskComplete(
    String taskId, {
    String completionNote = '',
  }) async {
    await _request(
      'PATCH',
      '/tasks/${Uri.encodeComponent(taskId)}/complete',
      body: {'completionNote': completionNote},
    );
    return true;
  }

  static Future<void> deleteTask(String taskId) async {
    await _request(
      'DELETE',
      '/tasks/${Uri.encodeComponent(taskId)}',
    );
  }

  static Future<void> deleteQuiz(String quizId) async {
    await _request(
      'DELETE',
      '/quizzes/${Uri.encodeComponent(quizId)}',
    );
  }

  static Future<void> deleteUser(String userId) async {
    await _request(
      'DELETE',
      '/students/${Uri.encodeComponent(userId)}',
    );
  }

  static Future<void> updateTaskAudience(
    String taskId,
    Map<String, dynamic> audience,
  ) async {
    await _request(
      'PATCH',
      '/tasks/${Uri.encodeComponent(taskId)}/audience',
      body: audience,
    );
  }

  static Future<void> updateQuizAudience(
    String quizId,
    Map<String, dynamic> audience,
  ) async {
    await _request(
      'PATCH',
      '/quizzes/${Uri.encodeComponent(quizId)}/audience',
      body: audience,
    );
  }

  static Future<List<Map<String, dynamic>>> getPrayerChecklists(
    String date,
  ) async {
    return _asMapList(
      await _request(
        'GET',
        '/prayer-checklists?date=${Uri.encodeQueryComponent(date)}',
      ),
    );
  }

  static Future<bool> savePrayerChecklist({
    required String date,
    required Map<String, bool> checks,
  }) async {
    await _request(
      'POST',
      '/prayer-checklists',
      body: {'date': date, 'checks': checks},
    );
    return true;
  }

  static Future<bool> updatePrayerChecklist({
    required String studentId,
    required String date,
    required Map<String, bool> checks,
  }) async {
    await _request(
      'PATCH',
      '/prayer-checklists/${Uri.encodeComponent(studentId)}',
      body: {'date': date, 'checks': checks},
    );
    return true;
  }
}
, caseSensitive: false).hasMatch(uri.path);
  }

  static Map<String, String>? mediaAuthHeaders(String url) {
    if (!isProtectedMediaUrl(url)) return null;
    final token = AuthService.token;
    if (token == null || token.isEmpty) return null;
    return {'Authorization': 'Bearer $token'};
  }

  static Future<({Uint8List bytes, String contentType, String filename})>
  downloadProtectedMedia(String url, {bool download = false}) async {
    final parsed = Uri.tryParse(url.trim());
    if (parsed == null || !isProtectedMediaUrl(url)) {
      throw const FormatException('رابط المرفق غير صالح.');
    }
    final uri = download
        ? parsed.replace(
            queryParameters: {...parsed.queryParameters, 'download': '1'},
          )
        : parsed;
    final token = AuthService.token;
    final headers = <String, String>{
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
    http.Response response;
    try {
      response = await _client
          .get(uri, headers: headers)
          .timeout(const Duration(seconds: 60));
    } on TimeoutException {
      throw const ApiConnectionException(
        'انتهت مهلة تحميل المرفق. تحقق من اتصال الإنترنت وحاول مجدداً.',
      );
    } on http.ClientException {
      throw const ApiConnectionException(
        'تعذر تحميل المرفق. تحقق من اتصال الإنترنت وحاول مجدداً.',
      );
    }

    final renewedToken = response.headers['x-session-token'];
    if (token != null &&
        renewedToken != null &&
        response.statusCode >= 200 &&
        response.statusCode < 300) {
      await AuthService.refreshToken(renewedToken, previousToken: token);
    }
    if (response.statusCode == 401 && !suppressUnauthorizedCallback) {
      final handler = onUnauthorized;
      if (handler != null) {
        unawaited(handler());
      }
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiResponseException(
        response.statusCode,
        'تعذر تحميل المرفق (${response.statusCode}).',
      );
    }
    final contentType =
        (response.headers['content-type'] ?? 'application/octet-stream')
            .split(';')
            .first
            .trim();
    final disposition = response.headers['content-disposition'] ?? '';
    final filenameMatch = RegExp(
      r'filename="?([^";\r\n]+)"?',
      caseSensitive: false,
    ).firstMatch(disposition);
    final filename = filenameMatch?.group(1)?.trim() ?? '';
    return (
      bytes: response.bodyBytes,
      contentType: contentType,
      filename: filename,
    );
  }

  static String _uploadedMediaUrl(Map<String, dynamic> data) {
    final storedUrl = data['url']?.toString().trim() ?? '';
    if (storedUrl.isNotEmpty) {
      final uri = Uri.tryParse(storedUrl);
      if (uri != null &&
          uri.host.isNotEmpty &&
          (uri.scheme == 'https' || (kDebugMode && uri.scheme == 'http'))) {
        return storedUrl;
      }
    }
    return '$baseUrl/media/${Uri.encodeComponent(data['id'].toString())}';
  }

  static Future<List<QuizModel>> getQuizzes() async {
    return _asMapList(await _request('GET', '/quizzes'))
        .map(QuizModel.fromJson)
        .toList();
  }

  static Future<Map<String, dynamic>> submitQuizAttempt(
    String quizId,
    List<int> answers,
  ) async {
    final response = await _request(
      'POST',
      '/quizzes/${Uri.encodeComponent(quizId)}/submit',
      body: {'answers': answers},
    );
    final result = response is Map<String, dynamic> && response['result'] is Map<String, dynamic>
        ? Map<String, dynamic>.from(response['result'] as Map<String, dynamic>)
        : <String, dynamic>{};
    return {...result, 'message': response is Map<String, dynamic> ? response['message'] : null};
  }

  static Future<List<QuizAttemptModel>> getStudentQuizAttempts(
    String studentId,
  ) async {
    if (AuthService.currentUser?.id != studentId) return [];
    return _asMapList(await _request('GET', '/quiz-attempts'))
        .map(QuizAttemptModel.fromJson)
        .toList();
  }

  static Future<List<Map<String, dynamic>>> getParentQuizAttempts() async =>
      _asMapList(await _request('GET', '/parents/quiz-attempts'));

  static Future<List<QuizResultModel>> getQuizResults(String quizId) async {
    return _asMapList(
          await _request(
            'GET',
            '/quizzes/${Uri.encodeComponent(quizId)}/results',
          ),
        )
        .map(QuizResultModel.fromJson)
        .toList();
  }

  static Future<bool> createQuiz(Map<String, dynamic> quizData) async {
    final payload = Map<String, dynamic>.from(quizData)..remove('admin');
    payload['questions'] = (payload['questions'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map((question) {
      final item = Map<String, dynamic>.from(question);
      return {
        'prompt': item['prompt'] ?? item['questionText'] ?? '',
        'options': item['options'] ?? <String>[],
        'answerIndex': item['answerIndex'] ?? item['correctAnswerIndex'] ?? 0,
      };
    }).toList();
    await _request('POST', '/quizzes', body: payload);
    return true;
  }

  static Future<List<TaskModel>> getStudentTasks(String studentId) async {
    final currentUser = AuthService.currentUser;
    final tasks = _asMapList(await _request('GET', '/tasks'))
        .map(TaskModel.fromJson)
        .toList();
    if (isAdminRole(currentUser?.role) || currentUser?.role == 'parent') {
      return tasks;
    }
    return tasks.where((task) => task.studentId == studentId).toList();
  }

  static Future<bool> createTask(Map<String, dynamic> taskData) async {
    final assignToGroup = taskData['assignToGroup'] == true;
    final studentIds = taskData['studentIds'] is List
        ? List<String>.from(taskData['studentIds'] as List)
        : [
            taskData['student']?.toString() ?? '',
          ].where((id) => id.isNotEmpty).toList();
    final payload = <String, dynamic>{
      'title': taskData['title'],
      'description': taskData['description'] ?? '',
      'assignToGroup': assignToGroup,
      'studentIds': assignToGroup ? <String>[] : studentIds,
      if (taskData['dueAt'] != null && taskData['dueAt'] != '')
        'dueAt': taskData['dueAt'],
      if (taskData['grade'] != null) 'grade': taskData['grade'],
      if (taskData['meetingGroup'] != null)
        'meetingGroup': taskData['meetingGroup'],
    };
    await _request('POST', '/tasks', body: payload);
    return true;
  }

  static Future<bool> toggleTaskComplete(
    String taskId, {
    String completionNote = '',
  }) async {
    await _request(
      'PATCH',
      '/tasks/${Uri.encodeComponent(taskId)}/complete',
      body: {'completionNote': completionNote},
    );
    return true;
  }

  static Future<void> deleteTask(String taskId) async {
    await _request(
      'DELETE',
      '/tasks/${Uri.encodeComponent(taskId)}',
    );
  }

  static Future<void> deleteQuiz(String quizId) async {
    await _request(
      'DELETE',
      '/quizzes/${Uri.encodeComponent(quizId)}',
    );
  }

  static Future<void> deleteUser(String userId) async {
    await _request(
      'DELETE',
      '/students/${Uri.encodeComponent(userId)}',
    );
  }

  static Future<void> updateTaskAudience(
    String taskId,
    Map<String, dynamic> audience,
  ) async {
    await _request(
      'PATCH',
      '/tasks/${Uri.encodeComponent(taskId)}/audience',
      body: audience,
    );
  }

  static Future<void> updateQuizAudience(
    String quizId,
    Map<String, dynamic> audience,
  ) async {
    await _request(
      'PATCH',
      '/quizzes/${Uri.encodeComponent(quizId)}/audience',
      body: audience,
    );
  }

  static Future<List<Map<String, dynamic>>> getPrayerChecklists(
    String date,
  ) async {
    return _asMapList(
      await _request(
        'GET',
        '/prayer-checklists?date=${Uri.encodeQueryComponent(date)}',
      ),
    );
  }

  static Future<bool> savePrayerChecklist({
    required String date,
    required Map<String, bool> checks,
  }) async {
    await _request(
      'POST',
      '/prayer-checklists',
      body: {'date': date, 'checks': checks},
    );
    return true;
  }

  static Future<bool> updatePrayerChecklist({
    required String studentId,
    required String date,
    required Map<String, bool> checks,
  }) async {
    await _request(
      'PATCH',
      '/prayer-checklists/${Uri.encodeComponent(studentId)}',
      body: {'date': date, 'checks': checks},
    );
    return true;
  }
}
