import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:material_ui/material_ui.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../data/colleges.dart';
import '../data/residence_options.dart';
import '../widgets/phone_field.dart';
import '../widgets/residence_location_fields.dart';
import 'login_screen.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullNameArabicController = TextEditingController();
  final _confessionFatherController = TextEditingController();
  String _phone = '';
  String _whatsapp = '';
  final _addressController = TextEditingController();
  final _fatherNameController = TextEditingController();
  String _parentPhone = '';
  final _emailController = TextEditingController();
  final _interestsController = TextEditingController();
  DateTime? _birthDate;
  String _gender = '';
  final _otherCollegeController = TextEditingController();
  String _academicYear = '';
  String _collegeChoice = '';
  String _governorate = '';
  String _city = '';
  String _grade = '';
  String _meetingGroup = '';
  List<Map<String, dynamic>> _meetingGroups = [];
  bool _groupsLoading = false;
  String? _groupsError;
  int _groupsLoadVersion = 0;

  bool _isDeacon = false;
  bool _isLoading = false;
  bool _isDeleting = false;

  @override
  void initState() {
    super.initState();
    _populateData();
  }

  void _populateData() {
    final user = AuthService.currentUser;
    if (user != null) {
      _fullNameArabicController.text = user.fullNameArabic;
      _confessionFatherController.text = user.confessionFather;
      _phone = user.phone;
      _whatsapp = user.whatsappNumber;
      _addressController.text = user.address;
      _fatherNameController.text = user.fatherName;
      _parentPhone = user.parentPhone;
      _emailController.text = user.email;
      _interestsController.text = user.interests;
      _birthDate = DateTime.tryParse(user.birthDate);
      _gender = user.gender == 'female' ? 'female' : (user.gender == 'male' ? 'male' : '');
      _isDeacon = user.isDeacon;
      _grade = user.grade;
      _academicYear = user.academicYear;
      _collegeChoice = collegeChoiceFor(user.college);
      _otherCollegeController.text = isKnownCollege(user.college)
          ? ''
          : user.college;
      _governorate = user.governorate;
      _city = user.city;
      _meetingGroup = user.meetingGroup;
    }
  }

  Future<void> _loadMeetingGroups(String grade) async {
    final version = ++_groupsLoadVersion;
    setState(() {
      _grade = grade;
      _meetingGroup = '';
      if (!isHigherEducationGrade(grade)) {
        _academicYear = '';
        _collegeChoice = '';
        _otherCollegeController.clear();
        _governorate = '';
        _city = '';
      }
      _meetingGroups = [];
      _groupsLoading = true;
      _groupsError = null;
    });
    try {
      final groups = await ApiService.getMeetingGroups(grade);
      if (!mounted || version != _groupsLoadVersion) return;
      setState(() => _meetingGroups = groups);
    } catch (_) {
      if (!mounted || version != _groupsLoadVersion) return;
      setState(
        () => _groupsError =
            'تعذر تحميل الاجتماعات. تحقق من الاتصال ثم أعد اختيار المرحلة.',
      );
    } finally {
      if (mounted && version == _groupsLoadVersion) {
        setState(() => _groupsLoading = false);
      }
    }
  }

  Future<void> _chooseBirthDate() async {
    final now = DateTime.now();
    final firstDate = DateTime(1900);
    final rawInitial =
        _birthDate ?? DateTime(now.year - 15, now.month, now.day);
    final initial = rawInitial.isBefore(firstDate)
        ? firstDate
        : (rawInitial.isAfter(now) ? now : rawInitial);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: firstDate,
      lastDate: now,
    );
    if (picked != null && mounted) {
      setState(() => _birthDate = picked);
    }
  }

  Future<String?> _promptCurrentPassword() async {
    final controller = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: const Text('تأكيد كلمة المرور'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'أدخل كلمة المرور الحالية لتأكيد تغيير البريد الإلكتروني أو رقم الهاتف.',
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                obscureText: true,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: 'كلمة المرور الحالية',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(controller.text),
              child: const Text('تأكيد'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    return result;
  }

  Future<void> _updateProfile() async {
    final user = AuthService.currentUser;
    if (user == null || !_formKey.currentState!.validate()) return;
    final completingGrade = user.role == 'student' && user.grade.isEmpty;
    if (completingGrade && _grade.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('اختر المرحلة قبل حفظ البيانات.'),
        ),
      );
      return;
    }

    final nextEmail = _emailController.text.trim().toLowerCase();
    final contactChanged =
        nextEmail != user.email.trim().toLowerCase() || _phone != user.phone;
    String? currentPassword;
    if (contactChanged) {
      currentPassword = await _promptCurrentPassword();
      if (!mounted) return;
      if (currentPassword == null || currentPassword.isEmpty) {
        return;
      }
    }

    setState(() => _isLoading = true);

    final updates = {
      'name': _fullNameArabicController.text.trim(),
      'email': nextEmail,
      'interests': _interestsController.text.trim(),
      'phone': _phone,
      if (currentPassword != null && currentPassword.isNotEmpty)
        'currentPassword': currentPassword,
      'confessionFather': _confessionFatherController.text.trim(),
      'whatsappNumber': _whatsapp,
      'address': _addressController.text.trim(),
      'fatherName': _fatherNameController.text.trim(),
      'guardianPhone': _parentPhone,
      'isDeacon': _isDeacon,
      if (_gender.isNotEmpty) 'gender': _gender,
      if (_birthDate != null)
        'birthDate': DateTime(
          _birthDate!.year,
          _birthDate!.month,
          _birthDate!.day,
          12,
        ).toUtc().toIso8601String(),
      if (user.role == 'student' && isHigherEducationGrade(_grade)) ...{
        'academicYear': _academicYear,
        'college': _collegeChoice == otherCollegeValue
            ? _otherCollegeController.text.trim()
            : _collegeChoice,
        'country': egyptCountryName,
        'governorate': _governorate,
        'city': _city,
      },
      if (completingGrade) 'grade': _grade,
    };

    try {
      final updatedUser = await ApiService.updateUser(user.id, updates);
      if (updatedUser != null) {
        await AuthService.updateUser(updatedUser);
        if (mounted) {
          setState(() {
            _populateData();
          });
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('تم تحديث البيانات الشخصية بنجاح')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'خطأ أثناء التحديث: ${e.toString().replaceFirst('Exception: ', '')}',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _confirmDeleteAccount() async {
    final password = await showDialog<String>(
      context: context,
      builder: (_) => const _DeleteAccountDialog(),
    );
    if (password == null || password.isEmpty || !mounted) return;

    setState(() => _isDeleting = true);
    var routeReplaced = false;
    try {
      await ApiService.deleteAccount(password);
      await ApiService.logout();
      if (!mounted) return;
      routeReplaced = true;
      unawaited(
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute<void>(builder: (_) => const LoginScreen()),
          (_) => false,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
    } finally {
      if (mounted && !routeReplaced) setState(() => _isDeleting = false);
    }
  }

  @override
  void dispose() {
    _fullNameArabicController.dispose();
    _confessionFatherController.dispose();
    _addressController.dispose();
    _fatherNameController.dispose();
    _emailController.dispose();
    _interestsController.dispose();
    _otherCollegeController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = AuthService.currentUser;

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: const Text('الملف الشخصي والبيانات الكنسية')),
        body: SafeArea(
          top: false,
          child: user == null
            ? const Center(child: Text('غير مسجل دخول'))
            : SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Form(
                  key: _formKey,
                  child: Column(
                    children: [
                      CircleAvatar(
                        radius: 45,
                        backgroundColor: Theme.of(context).colorScheme.primary,
                        foregroundImage: user.picture.isEmpty
                            ? null
                            : CachedNetworkImageProvider(user.picture, headers: ApiService.mediaAuthHeaders(user.picture)),
                        onForegroundImageError: user.picture.isEmpty
                            ? null
                            : (_, _) {},
                        child: Text(
                          user.name.isNotEmpty ? user.name[0] : 'C',
                          style: TextStyle(
                            fontSize: 36,
                            color: Theme.of(context).colorScheme.onPrimary,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      Text(
                        user.fullNameArabic.isNotEmpty
                            ? user.fullNameArabic
                            : user.name,
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                          color: Theme.of(context).colorScheme.onSurface,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        user.email.isEmpty
                            ? user.phone
                            : '${user.email}  ·  ${user.phone}',
                        textDirection: TextDirection.ltr,
                        textAlign: TextAlign.center,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13,
                          color: AppTheme.textSecondary(context),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Chip(
                        label: Text(user.roleInArabic),
                        backgroundColor: SemanticColors.of(context).goldSurface,
                      ),
                      if (user.gradeInArabic.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Chip(
                          avatar: const Icon(Icons.school_outlined, size: 18),
                          label: Text(user.gradeInArabic),
                          backgroundColor: SemanticColors.of(context).goldSurface,
                        ),
                      ],
                      if (isHigherEducationGrade(user.grade) &&
                          (user.academicYear.isNotEmpty ||
                              user.college.isNotEmpty ||
                              user.governorate.isNotEmpty)) ...[
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            if (user.academicYear.isNotEmpty)
                              Chip(
                                avatar: const Icon(Icons.school, size: 16),
                                label: Text(
                                  '\u0627\u0644\u0641\u0631\u0642\u0629: ${user.academicYear}',
                                ),
                                backgroundColor:
                                    SemanticColors.of(context).goldSurface,
                              ),
                            if (user.college.isNotEmpty)
                              Chip(
                                avatar: const Icon(
                                  Icons.account_balance,
                                  size: 16,
                                ),
                                label: Text(
                                  '\u0627\u0644\u0643\u0644\u064a\u0629: ${user.college}',
                                ),
                                backgroundColor:
                                    SemanticColors.of(context).goldSurface,
                              ),
                            if (user.governorate.isNotEmpty)
                              Chip(
                                avatar: const Icon(
                                  Icons.location_city_outlined,
                                  size: 16,
                                ),
                                label: Text(
                                  '\u0627\u0644\u0645\u062d\u0627\u0641\u0638\u0629: ${user.governorate}',
                                ),
                                backgroundColor:
                                    SemanticColors.of(context).goldSurface,
                              ),
                            if (user.city.isNotEmpty)
                              Chip(
                                avatar: const Icon(
                                  Icons.place_outlined,
                                  size: 16,
                                ),
                                label: Text('المدينة/المركز: ${user.city}'),
                                backgroundColor:
                                    SemanticColors.of(context).goldSurface,
                              ),
                          ],
                        ),
                      ],
                      if (user.role == 'student' && user.grade.isEmpty) ...[
                        const SizedBox(height: 16),
                        DropdownButtonFormField<String>(
                          key: ValueKey('profile-grade-$_grade'),
                          initialValue: _grade.isEmpty ? null : _grade,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'المرحلة الدراسية (تُحدد مرة واحدة)',
                            prefixIcon: Icon(Icons.school_outlined),
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'primary_1_3',
                              child: Text('المرحلة الابتدائية الأولى'),
                            ),
                            DropdownMenuItem(
                              value: 'primary_4_6',
                              child: Text('المرحلة الابتدائية الثانية'),
                            ),
                            DropdownMenuItem(
                              value: 'preparatory',
                              child: Text('المرحلة الإعدادية'),
                            ),
                            DropdownMenuItem(
                              value: 'secondary',
                              child: Text('المرحلة الثانوية'),
                            ),
                            DropdownMenuItem(
                              value: 'university',
                              child: Text('المرحلة الجامعية'),
                            ),
                            DropdownMenuItem(
                              value: 'expatriates',
                              child: Text('مرحلة المغتربين'),
                            ),
                          ],
                          onChanged: (value) {
                            if (value != null) {
                              unawaited(_loadMeetingGroups(value));
                            }
                          },
                        ),
                        if (_grade.isNotEmpty && _meetingGroups.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          Builder(
                            builder: (context) {
                              final validGroupIds = _meetingGroups
                                  .map((group) => group['id']?.toString() ?? '')
                                  .where((id) => id.isNotEmpty)
                                  .toSet();
                              return DropdownButtonFormField<String>(
                                key: ValueKey(
                                  'profile-meeting-group-$_grade-$_meetingGroup',
                                ),
                                initialValue:
                                    validGroupIds.contains(_meetingGroup)
                                    ? _meetingGroup
                                    : null,
                                isExpanded: true,
                                decoration: const InputDecoration(
                                  labelText: 'الاجتماع الفرعي',
                                  prefixIcon: Icon(Icons.groups_outlined),
                                ),
                                items: _meetingGroups
                                    .where(
                                      (group) =>
                                          (group['id']?.toString() ?? '')
                                              .isNotEmpty,
                                    )
                                    .map((group) {
                                      final id = group['id']?.toString() ?? '';
                                      return DropdownMenuItem(
                                        value: id,
                                        child: Text(
                                          group['name']?.toString() ?? '',
                                        ),
                                      );
                                    })
                                    .toList(),
                                onChanged: _groupsLoading
                                    ? null
                                    : (value) => setState(
                                        () => _meetingGroup = value ?? '',
                                      ),
                              );
                            },
                          ),
                        ],
                        if (_groupsLoading)
                          const Padding(
                            padding: EdgeInsets.only(top: 8),
                            child: LinearProgressIndicator(),
                          ),
                        if (_groupsError != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Text(
                              _groupsError!,
                              style: TextStyle(
                                color: Theme.of(context).colorScheme.error,
                              ),
                            ),
                          ),
                        if (!_groupsLoading &&
                            _groupsError == null &&
                            _grade.isNotEmpty &&
                            _meetingGroups.isEmpty)
                          const Padding(
                            padding: EdgeInsets.only(top: 8),
                            child: Text(
                              'لا توجد اجتماعات فرعية محددة لهذه المرحلة.',
                            ),
                          ),
                      ],
                      if (user.role == 'student' &&
                          isHigherEducationGrade(_grade)) ...[
                        const SizedBox(height: 16),
                        const Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            '\u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u062f\u0631\u0627\u0633\u0629 \u0648\u0627\u0644\u0625\u0642\u0627\u0645\u0629',
                            style: TextStyle(fontWeight: FontWeight.bold),
                          ),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          key: ValueKey(
                            'profile-academic-year-$_grade-$_academicYear',
                          ),
                          initialValue: academicYears.contains(_academicYear)
                              ? _academicYear
                              : null,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: '\u0627\u0644\u0641\u0631\u0642\u0629 *',
                          ),
                          hint: const Text('\u0627\u062e\u062a\u0631'),
                          items: [
                            ...academicYears.map(
                              (year) => DropdownMenuItem(
                                value: year,
                                child: Text(year),
                              ),
                            ),
                          ],
                          onChanged: (value) =>
                              setState(() => _academicYear = value ?? ''),
                          validator: (value) => value == null || value.isEmpty
                              ? '\u0627\u062e\u062a\u0631 \u0627\u0644\u0641\u0631\u0642\u0629'
                              : null,
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          key: ValueKey(
                            'profile-college-$_grade-$_collegeChoice',
                          ),
                          initialValue: _collegeChoice.isEmpty
                              ? null
                              : _collegeChoice,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: '\u0627\u0644\u0643\u0644\u064a\u0629 *',
                          ),
                          hint: const Text('\u0627\u062e\u062a\u0631'),
                          items: [
                            for (final group in collegeGroups)
                              for (final college in group.colleges)
                                if (college != otherCollegeLabel)
                                  DropdownMenuItem(
                                    value: college,
                                    child: Text(
                                      college,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                            DropdownMenuItem(
                              value: otherCollegeValue,
                              child: Text(otherCollegeLabel),
                            ),
                          ],
                          onChanged: (value) => setState(() {
                            _collegeChoice = value ?? '';
                            if (_collegeChoice != otherCollegeValue) {
                              _otherCollegeController.clear();
                            }
                          }),
                          validator: (value) => value == null || value.isEmpty
                              ? '\u0627\u062e\u062a\u0631 \u0627\u0644\u0643\u0644\u064a\u0629'
                              : null,
                        ),
                        if (_collegeChoice == otherCollegeValue) ...[
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _otherCollegeController,
                            maxLength: 160,
                            decoration: const InputDecoration(
                              labelText:
                                  '\u0627\u0643\u062a\u0628 \u0627\u0633\u0645 \u0627\u0644\u0643\u0644\u064a\u0629 *',
                              hintText:
                                  '\u0627\u0633\u0645 \u0627\u0644\u0643\u0644\u064a\u0629 \u0623\u0648 \u0627\u0644\u0645\u0639\u0647\u062f',
                            ),
                            validator: (value) =>
                                _collegeChoice == otherCollegeValue &&
                                    (value == null || value.trim().isEmpty)
                                ? 'اكتب اسم الكلية أو المعهد'
                                : null,
                          ),
                        ],
                        const SizedBox(height: 12),
                        ResidenceLocationFields(
                          governorate: _governorate,
                          city: _city,
                          onGovernorateChanged: (value) =>
                              setState(() => _governorate = value),
                          onCityChanged: (value) => setState(() => _city = value),
                        ),
                        const SizedBox(height: 20),
                      ],

                      const SizedBox(height: 20),

                      TextFormField(
                        controller: _fullNameArabicController,
                        decoration: InputDecoration(
                          labelText: 'الاسم رباعي باللغة العربية',
                          prefixIcon: Icon(
                            Icons.person,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      TextFormField(
                        controller: _confessionFatherController,
                        decoration: InputDecoration(
                          labelText: 'اسم أب الاعتراف',
                          prefixIcon: Icon(
                            Icons.church,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      PhoneField(
                        label: 'رقم الهاتف',
                        value: _phone,
                        required: true,
                        onChanged: (value) => setState(() => _phone = value),
                      ),
                      const SizedBox(height: 12),
                      PhoneField(
                        label: 'رقم الواتساب',
                        value: _whatsapp,
                        onChanged: (value) => setState(() => _whatsapp = value),
                      ),
                      const SizedBox(height: 12),

                      TextFormField(
                        controller: _addressController,
                        decoration: InputDecoration(
                          labelText: 'العنوان السكني (طور سيناء)',
                          prefixIcon: Icon(
                            Icons.home,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      TextFormField(
                        controller: _fatherNameController,
                        decoration: InputDecoration(
                          labelText: 'اسم الأب',
                          prefixIcon: Icon(
                            Icons.family_restroom,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      PhoneField(
                        label: 'رقم ولي الأمر',
                        value: _parentPhone,
                        onChanged: (value) =>
                            setState(() => _parentPhone = value),
                      ),
                      const SizedBox(height: 12),

                      TextFormField(
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        textDirection: TextDirection.ltr,
                        autocorrect: false,
                        decoration: InputDecoration(
                          labelText: 'البريد الإلكتروني',
                          prefixIcon: Icon(
                            Icons.email,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                        validator: (value) {
                          final email = value?.trim() ?? '';
                          if (email.isEmpty) return null;
                          return RegExp(
                                r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$',
                                caseSensitive: false,
                              ).hasMatch(email)
                              ? null
                              : 'أدخل بريداً إلكترونياً صحيحاً.';
                        },
                      ),
                      const SizedBox(height: 12),

                      TextFormField(
                        controller: _interestsController,
                        minLines: 2,
                        maxLines: 4,
                        maxLength: 500,
                        textCapitalization: TextCapitalization.sentences,
                        decoration: InputDecoration(
                          labelText: 'اهتماماتك (اختياري)',
                          hintText: 'مثال: الترانيم، القراءة، الرياضة...',
                          alignLabelWithHint: true,
                          prefixIcon: Icon(
                            Icons.interests_outlined,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      OutlinedButton.icon(
                        onPressed: _chooseBirthDate,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                        ),
                        icon: const Icon(Icons.calendar_month),
                        label: Text(
                          _birthDate == null
                              ? 'تاريخ الميلاد: اختر التاريخ'
                              : 'تاريخ الميلاد: ${DateFormat('yyyy/MM/dd').format(_birthDate!)}',
                        ),
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        key: ValueKey('profile-gender-$_gender'),
                        initialValue: _gender.isEmpty ? null : _gender,
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'النوع',
                          prefixIcon: Icon(
                            Icons.wc,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                        items: const [
                          DropdownMenuItem(value: 'male', child: Text('ذكر')),
                          DropdownMenuItem(value: 'female', child: Text('أنثى')),
                        ],
                        onChanged: (value) =>
                            setState(() => _gender = value ?? ''),
                      ),
                      const SizedBox(height: 12),

                      SwitchListTile.adaptive(
                        title: const Text('شماس بالمذبح المبارك'),
                        value: _isDeacon,
                        onChanged: (v) => setState(() => _isDeacon = v),
                      ),
                      const SizedBox(height: 20),

                      _isLoading
                          ? const CircularProgressIndicator()
                          : ElevatedButton.icon(
                              onPressed: _updateProfile,
                              icon: const Icon(Icons.save),
                              label: const Text('حفظ وتحديث البيانات'),
                            ),
                      const SizedBox(height: 20),
                      OutlinedButton.icon(
                        onPressed: _isDeleting ? null : _confirmDeleteAccount,
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Theme.of(context).colorScheme.error,
                          side: BorderSide(
                            color: Theme.of(
                              context,
                            ).colorScheme.error.withValues(alpha: 0.5),
                          ),
                          minimumSize: const Size.fromHeight(48),
                        ),
                        icon: const Icon(Icons.delete_outline),
                        label: Text(
                          _isDeleting ? 'جارٍ حذف الحساب...' : 'حذف الحساب',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
        ),
      ),
    );
  }
}

class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog();

  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final _passwordController = TextEditingController();
  String? _errorText;

  @override
  void dispose() {
    _passwordController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      scrollable: true,
      title: const Text('حذف الحساب نهائيًا؟'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'سيُحذف الحساب والسجلات الشخصية المرتبطة به. لا يمكن التراجع عن ذلك.',
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _passwordController,
            obscureText: true,
            autofocus: true,
            onChanged: (_) {
              if (_errorText != null) {
                setState(() => _errorText = null);
              }
            },
            decoration: InputDecoration(
              labelText: 'كلمة المرور للتأكيد',
              errorText: _errorText,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('إلغاء'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(context).colorScheme.error,
            foregroundColor: Theme.of(context).colorScheme.onError,
          ),
          onPressed: () {
            if (_passwordController.text.isEmpty) {
              setState(() => _errorText = 'أدخل كلمة المرور للتأكيد.');
              return;
            }
            Navigator.pop(context, _passwordController.text);
          },
          child: const Text('حذف الحساب'),
        ),
      ],
    );
  }
}
