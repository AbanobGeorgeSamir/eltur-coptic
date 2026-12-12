class ConfessionModel {
  final String id;
  final String studentId;
  final String studentName;
  final String adminId;
  final String adminName;
  final String date;
  final String note;

  ConfessionModel({
    required this.id,
    required this.studentId,
    required this.studentName,
    required this.adminId,
    required this.adminName,
    required this.date,
    required this.note,
  });

  factory ConfessionModel.fromJson(Map<String, dynamic> json) {
    final admin = json['admin'];
    final student = json['student'];
    final aName = admin is Map && admin['name'] != null
        ? admin['name'].toString()
        : 'أب الاعتراف';
    return ConfessionModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      studentId: student is Map
          ? (student['_id'] ?? student['id'] ?? '').toString()
          : (student?.toString() ?? ''),
      studentName: student is Map ? (student['name'] ?? '').toString() : '',
      adminId: admin is Map
          ? (admin['_id'] ?? admin['id'] ?? '').toString()
          : (admin?.toString() ?? ''),
      adminName: aName,
      date: (json['date'] ?? '').toString(),
      note: (json['note'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() {
    return {'student': studentId, 'admin': adminId, 'date': date, 'note': note};
  }
}
