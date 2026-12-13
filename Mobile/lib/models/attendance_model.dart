class AttendanceModel {
  final String id;
  final String studentId;
  final String adminId;
  final String date;
  final String service;
  final String status; // present, absent, excused
  final String note;

  AttendanceModel({
    required this.id,
    required this.studentId,
    required this.adminId,
    required this.date,
    required this.service,
    required this.status,
    required this.note,
  });

  factory AttendanceModel.fromJson(Map<String, dynamic> json) {
    final student = json['student'];
    final admin = json['admin'];
    return AttendanceModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      studentId: student is Map<String, dynamic>
          ? (student['_id'] ?? student['id'] ?? '').toString()
          : (student?.toString() ?? ''),
      adminId: admin is Map<String, dynamic>
          ? (admin['_id'] ?? admin['id'] ?? '').toString()
          : (admin?.toString() ?? ''),
      date: (json['date'] ?? '').toString(),
      service: (json['service'] ?? 'Sunday service').toString(),
      status: (json['status'] ?? '').toString(),
      note: (json['note'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'student': studentId,
      'admin': adminId,
      'date': date,
      'service': service,
      'status': status,
      'note': note,
    };
  }

  String get statusInArabic {
    switch (status) {
      case 'present':
        return 'حاضر';
      case 'absent':
        return 'غائب';
      case 'excused':
        return 'بعذر';
      case 'late':
        return 'متأخر';
      default:
        return 'غير محدد';
    }
  }
}
