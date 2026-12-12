import 'dart:async';

import 'package:material_ui/material_ui.dart';
import '../services/api_service.dart';
import '../services/push_notification_service.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _enabled = true;
  bool _phoneNotificationsEnabled = false;
  bool _loading = true;
  bool _savingPreference = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        ApiService.getNotifications(),
        ApiService.getVerseUpdatePreference(),
      ]);
      final phoneNotificationsEnabled = results[1] == true
          ? await PushNotificationService.syncIfPermissionGranted()
          : false;
      if (results[1] != true) {
        await PushNotificationService.setVerseUpdatesEnabled(false);
      }
      if (!mounted) return;
      setState(() {
        _items = results[0] as List<Map<String, dynamic>>;
        _enabled = results[1] as bool;
        _phoneNotificationsEnabled = phoneNotificationsEnabled;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _setPreference(bool value) async {
    final oldValue = _enabled;
    setState(() {
      _enabled = value;
      _savingPreference = true;
    });
    try {
      final saved = await ApiService.setVerseUpdatePreference(value);
      if (!mounted) return;
      setState(() => _enabled = saved);
      if (saved) {
        final phoneNotificationsEnabled =
            await PushNotificationService.requestPermissionAndRegister();
        if (mounted) {
          setState(
            () => _phoneNotificationsEnabled = phoneNotificationsEnabled,
          );
          if (!phoneNotificationsEnabled) _showPhoneNotificationMessage();
          if (phoneNotificationsEnabled) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('تم تفعيل إشعارات الآية على هذا الهاتف.'),
              ),
            );
          }
        }
        await _load();
      } else {
        await PushNotificationService.setVerseUpdatesEnabled(false);
        if (mounted) setState(() => _items = []);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _enabled = oldValue);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
    } finally {
      if (mounted) setState(() => _savingPreference = false);
    }
  }

  Future<void> _enablePhoneNotifications() async {
    if (!PushNotificationService.isAvailable) {
      _showPhoneNotificationMessage();
      return;
    }
    try {
      final enabled =
          await PushNotificationService.requestPermissionAndRegister();
      if (!mounted) return;
      setState(() => _phoneNotificationsEnabled = enabled);
      if (!enabled) _showPhoneNotificationMessage();
      if (enabled) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('تم تفعيل إشعارات الآية على هذا الهاتف.'),
          ),
        );
      }
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
    }
  }

  void _showPhoneNotificationMessage() {
    final message = PushNotificationService.isAvailable
        ? 'اسمح بإشعارات التطبيق من إعدادات الهاتف، وتأكد من اتصال الإنترنت.'
        : 'تعذر تهيئة الإشعارات على هذا الهاتف. أعد تشغيل التطبيق وحاول مجددًا.';
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  void _openVerse() {
    unawaited(
      Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => const UpdatedVerseScreen()),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('الإشعارات'),
          actions: [
            IconButton(
              tooltip: 'تحديث',
              onPressed: _loading ? null : _load,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
          children: [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('إشعارات الآية المميزة'),
              subtitle: const Text(
                'استقبل إشعارًا عند تغيير الآية. في الخلفية يفحص أندرويد التحديثات دوريًا وقد يتأخر وصول التنبيه.',
              ),
              value: _enabled,
              onChanged: _savingPreference ? null : _setPreference,
            ),
            const SizedBox(height: 12),
            if (!_loading && _enabled && !_phoneNotificationsEnabled)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: OutlinedButton.icon(
                  onPressed: _enablePhoneNotifications,
                  icon: const Icon(Icons.notifications_active_outlined),
                  label: const Text('تفعيل إشعارات الهاتف'),
                ),
              ),
            if (_loading)
              const Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: CircularProgressIndicator(),
                ),
              )
            else if (_error != null)
              Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!, textAlign: TextAlign.center),
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ],
                  ),
                ),
              )
            else if (!_enabled || _items.isEmpty)
              const Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('لا توجد إشعارات لتحديثات الآية حتى الآن.'),
                ),
              )
            else
              ..._items.map(
                (item) => Card(
                  child: ListTile(
                    leading: const Icon(Icons.menu_book_outlined),
                    title: Text(
                      item['title']?.toString() ?? 'تم تحديث الآية للجميع',
                    ),
                    subtitle: Text(
                      '${item['reference'] ?? ''}\n${item['text'] ?? ''}',
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                    ),
                    isThreeLine: true,
                    onTap: _openVerse,
                  ),
                ),
              ),
          ],
            ),
          ),
        ),
      ),
    );
  }
}

class UpdatedVerseScreen extends StatefulWidget {
  const UpdatedVerseScreen({super.key});

  @override
  State<UpdatedVerseScreen> createState() => _UpdatedVerseScreenState();
}

class _UpdatedVerseScreenState extends State<UpdatedVerseScreen> {
  Map<String, dynamic>? _verse;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final verse = await ApiService.getFeaturedVerse();
      if (!mounted) return;
      setState(() {
        _verse = verse;
        _error = null;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) => Directionality(
    textDirection: TextDirection.rtl,
    child: Scaffold(
      appBar: AppBar(title: const Text('الآية المحدثة للجميع')),
      body: SafeArea(
        top: false,
        child: RefreshIndicator(
          onRefresh: _load,
          child: LayoutBuilder(
            builder: (context, constraints) => SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: constraints.maxHeight),
                child: Center(
                  child: _loading
                      ? const CircularProgressIndicator()
                      : _error != null
                      ? Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_error!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              FilledButton.icon(
                                onPressed: _load,
                                icon: const Icon(Icons.refresh),
                                label: const Text('إعادة المحاولة'),
                              ),
                            ],
                          ),
                        )
                      : _verse == null
                      ? const Text('لا توجد آية مميزة متاحة حالياً.')
                      : Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _verse!['text']?.toString() ?? '',
                                textAlign: TextAlign.center,
                                style: Theme.of(context).textTheme.headlineSmall,
                              ),
                              const SizedBox(height: 16),
                              Text(
                                _verse!['reference']?.toString() ?? '',
                                textAlign: TextAlign.center,
                              ),
                            ],
                          ),
                        ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
