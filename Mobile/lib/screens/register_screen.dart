import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import '../data/colleges.dart'
    show academicYears, collegeGroups, otherCollegeValue, otherCollegeLabel;
import '../data/residence_options.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../models/user_model.dart';
import '../services/auth_service.dart';
import '../services/push_notification_service.dart';
import '../widgets/residence_location_fields.dart';
import 'home_screen.dart';
import 'privacy_policy_screen.dart';
import '../widgets/phone_field.dart';
import '../widgets/theme_toggle_button.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();

  final _usernameController = TextEditingController();
  final _passwordController = TextEditingController();
  final _fullNameArabicController = TextEditingController();
  final _confessionFatherController = TextEditingController();
  String _phone = '';
  String _whatsapp = '';
  final _addressController = TextEditingController();
  final _fatherNameController = TextEditingController();
  String _parentPhone = '';
  final _emailController = TextEditingController();
  final _interestsController = TextEditingController();
  final _birthDateController = TextEditingController();
  final _nationalIdController = TextEditingController();
  final _otherCollegeController = TextEditingController();
  bool _fatherNameManuallyEdited = false;
  bool _usernameManuallyEdited = false;

  String _gender = 'male';
  bool _isDeacon = false;
  bool _privacyPolicyAccepted = false;
  bool _isLoading = false;
  bool _obscurePassword = true;
  String _grade = '';
  String _academicYear = '';
  String _college = '';
  String _governorate = '';
  String _city = '';

  static const _grades = <Map<String, String>>[
    {
      'id': 'primary_1_3',
      'label':
          'المرحلة الابتدائية الأولى (من الصف الأول إلى الصف الثالث الابتدائي)',
    },
    {
      'id': 'primary_4_6',
      'label':
          'المرحلة الابتدائية الثانية (من الصف الرابع إلى الصف السادس الابتدائي)',
    },
    {'id': 'preparatory', 'label': 'المرحلة الإعدادية'},
    {'id': 'secondary', 'label': 'المرحلة الثانوية'},
    {'id': 'university', 'label': 'المرحلة الجامعية'},
    {'id': 'expatriates', 'label': 'مرحلة المغتربين'},
  ];
  Future<void> _selectBirthDate() async {
    final today = DateTime.now();
    final firstDate = DateTime(1900);
    final lastDate = DateTime(today.year, today.month, today.day);
    final existingDate = DateTime.tryParse(_birthDateController.text);
    var initialDate =
        existingDate ?? DateTime(today.year - 18, today.month, today.day);
    if (initialDate.isBefore(firstDate)) initialDate = firstDate;
    if (initialDate.isAfter(lastDate)) initialDate = lastDate;
    final selectedDate = await showDatePicker(
      context: context,
      initialDate: initialDate,
      firstDate: firstDate,
      lastDate: lastDate,
    );
    if (selectedDate == null || !mounted) return;
    setState(() {
      _birthDateController.text = selectedDate
          .toIso8601String()
          .split('T')
          .first;
    });
  }

  String? _birthDateFromNationalId(String nationalId) {
    if (!RegExp(r'^[23]\d{13}$').hasMatch(nationalId)) return null;

    final century = nationalId[0] == '2' ? 1900 : 2000;
    final year = century + int.parse(nationalId.substring(1, 3));
    final month = int.parse(nationalId.substring(3, 5));
    final day = int.parse(nationalId.substring(5, 7));
    final date = DateTime(year, month, day);
    final today = DateTime.now();
    final todayDate = DateTime(today.year, today.month, today.day);

    if (date.year != year ||
        date.month != month ||
        date.day != day ||
        date.isAfter(todayDate)) {
      return null;
    }

    return '${year.toString().padLeft(4, '0')}-'
        '${month.toString().padLeft(2, '0')}-'
        '${day.toString().padLeft(2, '0')}';
  }

  void _updateFatherNameFromFullName(String fullName) {
    final nameParts = fullName.trim().split(RegExp(r'\s+'));
    if (!_fatherNameManuallyEdited) {
      _fatherNameController.text = nameParts.length > 1 ? nameParts[1] : '';
    }
    if (!_usernameManuallyEdited) {
      final nonEmpty = nameParts.where((part) => part.isNotEmpty).take(2).toList();
      _usernameController.text = nonEmpty.join('_');
    }
  }

  @override
  void dispose() {
    _usernameController.dispose();
    _passwordController.dispose();
    _fullNameArabicController.dispose();
    _confessionFatherController.dispose();
    _addressController.dispose();
    _fatherNameController.dispose();
    _emailController.dispose();
    _interestsController.dispose();
    _birthDateController.dispose();
    _nationalIdController.dispose();
    _otherCollegeController.dispose();
    super.dispose();
  }

  Future<void> _register() async {
    if (!_formKey.currentState!.validate()) return;
    if (!_privacyPolicyAccepted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يجب الموافقة على سياسة الخصوصية للمتابعة'),
        ),
      );
      return;
    }
    if (_grade.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('اختر مرحلتك قبل إكمال التسجيل.')),
      );
      return;
    }

    setState(() => _isLoading = true);

    final userData = {
      'name': _fullNameArabicController.text.trim(),
      'username': _usernameController.text.trim(),
      'password': _passwordController.text,
      'email': _emailController.text.trim().toLowerCase(),
      'interests': _interestsController.text.trim(),
      'phone': _phone,
      'fullNameArabic': _fullNameArabicController.text.trim(),
      'confessionFather': _confessionFatherController.text.trim(),
      'address': _addressController.text.trim(),
      'fatherName': _fatherNameController.text.trim(),
      'guardianPhone': _parentPhone,
      'birthDate': _birthDateController.text.trim(),
      'gender': _gender,
      'nationalId': _nationalIdController.text.trim(),
      'isDeacon': _isDeacon,
      'whatsappNumber': _whatsapp.isNotEmpty ? _whatsapp : _phone,
      'privacyAccepted': _privacyPolicyAccepted,
      'grade': _grade,
      if (isHigherEducationGrade(_grade)) 'academicYear': _academicYear,
      if (isHigherEducationGrade(_grade))
        'college': _college == otherCollegeValue
            ? _otherCollegeController.text.trim()
            : _college,
      if (isHigherEducationGrade(_grade)) 'country': egyptCountryName,
      if (isHigherEducationGrade(_grade)) 'governorate': _governorate,
      if (isHigherEducationGrade(_grade)) 'city': _city,
    };

    var routeReplaced = false;
    try {
      final response = await ApiService.register(userData);
      final rawUser = response['user'];
      if (rawUser is! Map) {
        throw Exception('استجابة التسجيل غير مكتملة.');
      }
      final user = UserModel.fromJson(
        Map<String, dynamic>.from(rawUser),
      );
      final token = response['token']?.toString();
      if (token == null || token.isEmpty) {
        throw Exception('لم يُرجع الخادم رمز جلسة صالحاً.');
      }
      await AuthService.saveSession(user, token);
      unawaited(PushNotificationService.syncIfPermissionGranted());

      if (!mounted) return;

      routeReplaced = true;
      unawaited(
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute<void>(builder: (_) => const HomeScreen()),
          (_) => false,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'خطأ أثناء التسجيل: ${e.toString().replaceAll('Exception: ', '')}',
          ),
        ),
      );
    } finally {
      if (mounted && !routeReplaced) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          actions: const [ThemeToggleButton(), SizedBox(width: 8)],
          title: const Text(
            'استمارة تسجيل بيانات الخادم/المخدوم',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        body: SafeArea(
          top: false,
          child: SingleChildScrollView(
          padding: const EdgeInsets.all(20.0),
          child: AutofillGroup(
            child: Form(
              key: _formKey,
              child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'استمارة تسجيل بيانات الخادم/المخدوم',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
                const SizedBox(height: 16),

                TextFormField(
                  controller: _fullNameArabicController,
                  autofillHints: const [AutofillHints.name],
                  onChanged: _updateFatherNameFromFullName,
                  decoration: InputDecoration(
                    labelText: 'الاسم رباعي باللغة العربية *',
                    prefixIcon: Icon(
                      Icons.person,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  validator: (v) =>
                      v == null || v.trim().split(RegExp(r'\s+')).length < 4
                      ? 'يرجى إدخال الاسم رباعياً'
                      : null,
                ),
                const SizedBox(height: 12),

                Column(
                  children: [
                    TextFormField(
                      controller: _usernameController,
                      autofillHints: const [AutofillHints.newUsername],
                      onChanged: (_) => _usernameManuallyEdited = true,
                      decoration: InputDecoration(
                        labelText: 'اسم المستخدم *',
                        prefixIcon: Icon(
                          Icons.account_circle,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      validator: (v) {
                        final trimmed = v?.trim() ?? '';
                        if (trimmed.isEmpty) return 'مطلوب';
                        if (RegExp(r'\s').hasMatch(trimmed)) {
                          return 'اسم المستخدم لا يجب أن يحتوي على مسافات';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _passwordController,
                      autofillHints: const [AutofillHints.newPassword],
                      obscureText: _obscurePassword,
                      maxLength: 256,
                      decoration: InputDecoration(
                        labelText: 'كلمة المرور *',
                        prefixIcon: Icon(
                          Icons.lock,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        suffixIcon: Semantics(
                          button: true,
                          toggled: !_obscurePassword,
                          label: _obscurePassword
                              ? 'إظهار كلمة المرور'
                              : 'إخفاء كلمة المرور',
                          child: IconButton(
                            tooltip: _obscurePassword
                                ? 'إظهار كلمة المرور'
                                : 'إخفاء كلمة المرور',
                            icon: Icon(
                              _obscurePassword
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                            onPressed: () => setState(
                              () => _obscurePassword = !_obscurePassword,
                            ),
                          ),
                        ),
                      ),
                      validator: (v) {
                        if (v == null || v.length < 8 || v.length > 256) {
                          return 'كلمة المرور يجب أن تكون بين 8 و256 حرفاً وتحتوي على حرف ورقم على الأقل.';
                        }
                        final hasLetter = RegExp(r'[A-Za-z\u0600-\u06FF]').hasMatch(v);
                        final hasDigit = RegExp(r'\d').hasMatch(v);
                        final allSame = RegExp(r'^(.)\1+$').hasMatch(v);
                        if (!hasLetter || !hasDigit || allSame) {
                          return 'كلمة المرور يجب أن تحتوي على حرف ورقم على الأقل.';
                        }
                        return null;
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                DropdownButtonFormField<String>(
                  initialValue: _grade.isEmpty ? null : _grade,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: 'المرحلة الدراسية *',
                    prefixIcon: Icon(
                      Icons.school_outlined,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  items: _grades
                      .map(
                        (grade) => DropdownMenuItem(
                          value: grade['id'],
                          child: Text(
                            grade['label']!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) {
                      setState(() {
                        _grade = value;
                        if (!isHigherEducationGrade(value)) {
                          _academicYear = '';
                          _college = '';
                          _otherCollegeController.clear();
                          _governorate = '';
                          _city = '';
                        }
                      });
                    }
                  },
                  validator: (value) => value == null || value.isEmpty
                      ? 'يرجى اختيار المرحلة الدراسية'
                      : null,
                ),
                const SizedBox(height: 4),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    'سيُراجع الأدمن طلبك ويضيفك إلى الاجتماع المناسب من إدارة الطلاب.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.textSecondary(context),
                    ),
                  ),
                ),
                if (isHigherEducationGrade(_grade)) ...[
                  const SizedBox(height: 12),
                  Card(
                    color: SemanticColors.of(context).goldSurface,
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'بيانات الدراسة والإقامة',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.bold,
                              color: AppTheme.textPrimary(context),
                            ),
                          ),
                          const SizedBox(height: 12),
                          DropdownButtonFormField<String>(
                            key: ValueKey(
                              'register-academic-year-$_grade-$_academicYear',
                            ),
                            initialValue: _academicYear.isEmpty
                                ? null
                                : _academicYear,
                            isExpanded: true,
                            decoration: InputDecoration(
                              labelText: 'الفرقة *',
                              prefixIcon: Icon(
                                Icons.groups_outlined,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                            ),
                            hint: const Text('اختر'),
                            items: academicYears
                                .map(
                                  (year) => DropdownMenuItem(
                                    value: year,
                                    child: Text(
                                      year,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                )
                                .toList(),
                            onChanged: (value) =>
                                setState(() => _academicYear = value ?? ''),
                            validator: (value) => value == null || value.isEmpty
                                ? 'يرجى اختيار الفرقة'
                                : null,
                          ),
                          const SizedBox(height: 12),
                          DropdownButtonFormField<String>(
                            key: ValueKey('register-college-$_grade-$_college'),
                            initialValue: _college.isEmpty ? null : _college,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              labelText: 'الكلية *',
                              prefixIcon: Icon(Icons.school_outlined),
                            ),
                            hint: const Text('اختر'),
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
                              _college = value ?? '';
                              if (_college != otherCollegeValue) {
                                _otherCollegeController.clear();
                              }
                            }),
                            validator: (value) => value == null || value.isEmpty
                                ? 'اختر الكلية'
                                : null,
                          ),
                          if (_college == otherCollegeValue) ...[
                            const SizedBox(height: 12),
                            TextFormField(
                              controller: _otherCollegeController,
                              maxLength: 160,
                              decoration: const InputDecoration(
                                labelText: 'اكتب اسم الكلية *',
                                hintText: 'اسم الكلية أو المعهد',
                                prefixIcon: Icon(Icons.edit_outlined),
                              ),
                              validator: (value) =>
                                  _college == otherCollegeValue &&
                                      (value == null || value.trim().isEmpty)
                                  ? 'يرجى كتابة اسم الكلية أو المعهد'
                                  : null,
                            ),
                          ],
                          const SizedBox(height: 12),
                          ResidenceLocationFields(
                            governorate: _governorate,
                            city: _city,
                            onGovernorateChanged: (value) =>
                                setState(() => _governorate = value),
                            onCityChanged: (value) =>
                                setState(() => _city = value),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),

                TextFormField(
                  controller: _confessionFatherController,
                  decoration: InputDecoration(
                    labelText: 'اسم أب الاعتراف *',
                    prefixIcon: Icon(
                      Icons.church,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  validator: (v) => v == null || v.trim().isEmpty
                      ? 'يرجى إدخال اسم أب الاعتراف'
                      : null,
                ),
                const SizedBox(height: 12),

                PhoneField(
                  label: 'رقم الهاتف *',
                  value: _phone,
                  required: true,
                  onChanged: (value) => setState(() => _phone = value),
                ),
                const SizedBox(height: 12),
                PhoneField(
                  label: 'رقم الواتساب (اختياري)',
                  value: _whatsapp,
                  onChanged: (value) => setState(() => _whatsapp = value),
                ),
                const SizedBox(height: 12),

                TextFormField(
                  controller: _addressController,
                  decoration: InputDecoration(
                    labelText: 'العنوان السكني (طور سيناء) *',
                    prefixIcon: Icon(
                      Icons.home,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  validator: (v) => v == null || v.trim().isEmpty
                      ? 'يرجى كتابة العنوان'
                      : null,
                ),
                const SizedBox(height: 12),

                TextFormField(
                  controller: _fatherNameController,
                  onChanged: (_) => _fatherNameManuallyEdited = true,
                  decoration: InputDecoration(
                    labelText: 'اسم الأب *',
                    prefixIcon: Icon(
                      Icons.family_restroom,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  validator: (v) => v == null || v.trim().isEmpty
                      ? 'يرجى إدخال اسم الأب'
                      : null,
                ),
                const SizedBox(height: 12),
                PhoneField(
                  label: 'رقم ولي الأمر *',
                  value: _parentPhone,
                  required: true,
                  onChanged: (value) => setState(() => _parentPhone = value),
                ),
                const SizedBox(height: 12),

                Column(
                  children: [
                    TextFormField(
                      controller: _emailController,
                      autofillHints: const [AutofillHints.email],
                      keyboardType: TextInputType.emailAddress,
                      autocorrect: false,
                      textDirection: TextDirection.ltr,
                      decoration: InputDecoration(
                        labelText: 'البريد الإلكتروني (اختياري)',
                        prefixIcon: Icon(
                          Icons.email,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      validator: (v) {
                        final email = v?.trim() ?? '';
                        if (email.isEmpty) return null;
                        return !RegExp(
                              r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$',
                              caseSensitive: false,
                            ).hasMatch(email)
                            ? 'أدخل بريداً إلكترونياً صحيحاً.'
                            : null;
                      },
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
                const SizedBox(height: 12),

                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    'اهتماماتك *',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'اكتب اهتمامًا أو أكثر بحرية. تُحفظ مع ملفك الشخصي.',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary(context),
                  ),
                ),
                const SizedBox(height: 8),
                TextFormField(
                  controller: _interestsController,
                  minLines: 2,
                  maxLines: 4,
                  maxLength: 500,
                  textCapitalization: TextCapitalization.sentences,
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'اكتب اهتمامًا واحدًا على الأقل.'
                      : null,
                  decoration: InputDecoration(
                    labelText: 'الاهتمامات',
                    hintText: 'اكتب اهتماماتك هنا...',
                    alignLabelWithHint: true,
                    prefixIcon: Icon(
                      Icons.interests_outlined,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                ),
                const SizedBox(height: 12),

                Column(
                  children: [
                    TextFormField(
                      controller: _birthDateController,
                      readOnly: true,
                      onTap: _selectBirthDate,
                      decoration: InputDecoration(
                        labelText: 'تاريخ الميلاد *',
                        prefixIcon: Icon(
                          Icons.cake,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      validator: (value) {
                        final date = DateTime.tryParse(value?.trim() ?? '');
                        if (date == null) return 'يرجى اختيار تاريخ الميلاد';
                        final today = DateTime.now();
                        if (date.isAfter(
                          DateTime(today.year, today.month, today.day),
                        )) {
                          return 'تاريخ الميلاد يجب أن يكون اليوم أو قبله';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _nationalIdController,
                      onChanged: (value) {
                        final birthDate = _birthDateFromNationalId(value);
                        if (birthDate != null) {
                          _birthDateController.text = birthDate;
                        }
                      },
                      keyboardType: TextInputType.number,
                      inputFormatters: [
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(14),
                      ],
                      decoration: InputDecoration(
                        labelText: 'الرقم القومي (14 رقم) *',
                        prefixIcon: Icon(
                          Icons.credit_card,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      validator: (value) {
                        final trimmed = value?.trim() ?? '';
                        if (!RegExp(r'^\d{14}$').hasMatch(trimmed)) {
                          return 'أدخل الرقم القومي المكوّن من 14 رقماً';
                        }
                        if (_birthDateFromNationalId(trimmed) == null) {
                          return 'الرقم القومي غير صالح أو تاريخ الميلاد بداخله غير صحيح';
                        }
                        return null;
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12.0),
                    child: Column(
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            const Text('النوع: '),
                            ChoiceChip(
                              label: const Text('ذكر'),
                              selected: _gender == 'male',
                              onSelected: (_) =>
                                  setState(() => _gender = 'male'),
                            ),
                            ChoiceChip(
                              label: const Text('أنثى'),
                              selected: _gender == 'female',
                              onSelected: (_) =>
                                  setState(() => _gender = 'female'),
                            ),
                          ],
                        ),
                        const Divider(),
                        SwitchListTile.adaptive(
                          title: const Text(
                            'هل المتقدم شماس بالمذبح المبارك؟ (شماس)',
                          ),
                          value: _isDeacon,
                          onChanged: (v) => setState(() => _isDeacon = v),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CheckboxListTile(
                      value: _privacyPolicyAccepted,
                      activeColor: Theme.of(context).colorScheme.primary,
                      controlAffinity: ListTileControlAffinity.leading,
                      contentPadding: EdgeInsets.zero,
                      onChanged: (v) =>
                          setState(() => _privacyPolicyAccepted = v ?? false),
                      title: const Text(
                        'قرأت ووافقت على سياسة الخصوصية والشروط الكنسية',
                      ),
                    ),
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(
                        onPressed: () {
                          unawaited(
                            Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const PrivacyPolicyScreen(),
                              ),
                            ),
                          );
                        },
                        icon: const Icon(Icons.privacy_tip_outlined, size: 18),
                        label: const Text('قراءة سياسة الخصوصية'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                _isLoading
                    ? const Center(child: CircularProgressIndicator())
                    : ElevatedButton(
                        onPressed: _register,
                        child: const Text('إنشاء الحساب'),
                      ),
                const SizedBox(height: 24),
              ],
            ),
            ),
          ),
        ),
        ),
      ),
    );
  }
}
