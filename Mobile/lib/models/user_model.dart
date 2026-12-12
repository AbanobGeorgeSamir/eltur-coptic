class UserModel {
  static String _str(dynamic value, [String fallback = '']) {
    if (value == null) return fallback;
    return value.toString();
  }

  static String? _nullableId(dynamic value) {
    if (value == null) return null;
    if (value is Map) {
      final raw = value['_id'] ?? value['id'];
      return raw?.toString();
    }
    return value.toString();
  }

  final String id;
  final String name;
  final String username;
  final String email;
  final String interests;
  final String phone;
  final String role; // admin, primary_admin, secondary_admin, student, parent
  final String roleLabel;
  final String grade;
  final String academicYear;
  final String college;
  final String country;
  final String governorate;
  final String city;
  final String meetingGroup;
  final String? assignedAdmin;
  final String fullNameArabic;
  final String confessionFather;
  final String address;
  final String fatherName;
  final String parentPhone;
  final String picture;
  final String birthDate;
  final String gender;
  final String nationalId;
  final bool isDeacon;
  final String whatsappNumber;
  final bool privacyPolicyAccepted;
  final String? childStudentId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is UserModel && id.isNotEmpty && other.id == id);

  @override
  int get hashCode => id.isNotEmpty ? id.hashCode : identityHashCode(this);

  UserModel({
    required this.id,
    required this.name,
    required this.username,
    required this.email,
    required this.interests,
    required this.phone,
    required this.role,
    this.roleLabel = '',
    required this.grade,
    this.academicYear = '',
    this.college = '',
    this.country = '',
    this.governorate = '',
    this.city = '',
    required this.meetingGroup,
    this.assignedAdmin,
    required this.fullNameArabic,
    required this.confessionFather,
    required this.address,
    required this.fatherName,
    required this.parentPhone,
    required this.picture,
    required this.birthDate,
    required this.gender,
    required this.nationalId,
    required this.isDeacon,
    required this.whatsappNumber,
    required this.privacyPolicyAccepted,
    this.childStudentId,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    final meetingGroupRaw = json['meetingGroup'];
    return UserModel(
      id: _str(json['_id'] ?? json['id']),
      name: _str(json['name']),
      username: _str(json['username']),
      email: _str(json['email']),
      interests: _str(json['interests']),
      phone: _str(json['phone']),
      role: _str(json['role'], 'student'),
      roleLabel: _str(json['roleLabel']),
      grade: _str(json['grade']),
      academicYear: _str(json['academicYear']),
      college: _str(json['college']),
      country: _str(json['country']),
      governorate: _str(json['governorate']),
      city: _str(json['city']),
      meetingGroup: meetingGroupRaw is Map
          ? _str(meetingGroupRaw['_id'] ?? meetingGroupRaw['id'])
          : _str(meetingGroupRaw),
      assignedAdmin: _nullableId(json['assignedAdmin']),
      fullNameArabic: _str(json['fullNameArabic'] ?? json['name']),
      confessionFather: _str(json['confessionFather']),
      address: _str(json['address']),
      fatherName: _str(json['fatherName']),
      parentPhone: _str(json['guardianPhone'] ?? json['parentPhone']),
      picture: _str(json['picture']),
      birthDate: _str(json['birthDate']),
      gender: _str(json['gender'], 'male'),
      nationalId: _str(json['nationalId']),
      isDeacon: json['isDeacon'] == true,
      whatsappNumber: _str(json['whatsappNumber'] ?? json['phone']),
      privacyPolicyAccepted:
          json['privacyAcceptedAt'] != null ||
          json['privacyPolicyAccepted'] == true,
      childStudentId: _nullableId(json['childStudentId']),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      '_id': id,
      'name': name,
      'username': username,
      'email': email,
      'interests': interests,
      'phone': phone,
      'role': role,
      'roleLabel': roleLabel,
      'grade': grade,
      'academicYear': academicYear,
      'college': college,
      'country': country,
      'governorate': governorate,
      'city': city,
      'meetingGroup': meetingGroup,
      'assignedAdmin': assignedAdmin,
      'fullNameArabic': fullNameArabic,
      'confessionFather': confessionFather,
      'address': address,
      'fatherName': fatherName,
      'guardianPhone': parentPhone,
      'picture': picture,
      'birthDate': birthDate,
      'gender': gender,
      'nationalId': nationalId,
      'isDeacon': isDeacon,
      'whatsappNumber': whatsappNumber,
      'privacyAcceptedAt': privacyPolicyAccepted ? true : null,
      'childStudentId': childStudentId,
    };
  }

  Map<String, dynamic> toSessionCacheJson() => {
    '_id': id,
    'name': name,
    'fullNameArabic': fullNameArabic,
    'username': username,
    'picture': picture,
    'role': role,
    'roleLabel': roleLabel,
    'grade': grade,
    'academicYear': academicYear,
    'college': college,
    'country': country,
    'governorate': governorate,
    'city': city,
    'meetingGroup': meetingGroup,
    'assignedAdmin': assignedAdmin,
  };

  String get roleInArabic {
    if (roleLabel.isNotEmpty) return roleLabel;
    if (role.startsWith('admin_') ||
        role == 'primary_admin' ||
        role == 'secondary_admin' ||
        role == 'grade_admin') {
      return 'مسؤول مرحلة';
    }
    switch (role) {
      case 'admin':
        return 'مسؤول خدمة (أمين عام)';
      case 'servant':
        return 'خادم إعدادي خدمة';
      case 'parent':
        return 'ولي أمر (أب/أم)';
      case 'student':
      default:
        return 'المخدوم';
    }
  }

  String get gradeInArabic {
    switch (grade) {
      case 'primary_1_3':
        return 'المرحلة الابتدائية الأولى (من الصف الأول إلى الصف الثالث الابتدائي)';
      case 'primary_4_6':
        return 'المرحلة الابتدائية الثانية (من الصف الرابع إلى الصف السادس الابتدائي)';
      case 'primary':
        return 'ابتدائي (حساب سابق)';
      case 'preparatory':
        return 'المرحلة الإعدادية';
      case 'secondary':
        return 'المرحلة الثانوية';
      case 'university':
        return 'المرحلة الجامعية';
      case 'expatriates':
        return 'مرحلة المغتربين';
      default:
        return '';
    }
  }

  bool get isExpatriate => grade == 'expatriates';
}
