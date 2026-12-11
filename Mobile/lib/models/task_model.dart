class TaskModel {
  final String id;
  final String title;
  final String description;
  final String studentId;
  final String studentName;
  final String adminName;
  final String dueAt;
  final String completionNote;
  final bool isCompleted;
  final bool isGroupTask;
  final String audienceMode;
  final String grade;
  final String meetingGroup;
  final int completedCount;
  final List<TaskCompletionModel> completions;

  TaskModel({
    required this.id,
    required this.title,
    required this.description,
    required this.studentId,
    required this.studentName,
    required this.adminName,
    required this.dueAt,
    required this.completionNote,
    required this.isCompleted,
    required this.isGroupTask,
    required this.audienceMode,
    required this.grade,
    required this.meetingGroup,
    required this.completedCount,
    required this.completions,
  });

  factory TaskModel.fromJson(Map<String, dynamic> json) {
    final admin = json['admin'];
    final student = json['student'];
    final meetingGroupRaw = json['meetingGroup'];
    final aName = admin is Map<String, dynamic> && admin['name'] != null
        ? admin['name'].toString()
        : 'الخادم المسؤول';
    final completionsList = (json['completions'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(
          (completion) => TaskCompletionModel.fromJson(
            Map<String, dynamic>.from(completion),
          ),
        )
        .toList();
    return TaskModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      studentId: student is Map<String, dynamic>
          ? (student['_id'] ?? student['id'] ?? '').toString()
          : (student?.toString() ?? ''),
      studentName: student is Map<String, dynamic> ? (student['name'] ?? '').toString() : '',
      adminName: aName,
      dueAt: (json['dueAt'] ?? '').toString(),
      completionNote: (json['completionNote'] ?? '').toString(),
      isCompleted: json['completedAt'] != null,
      isGroupTask: json['assignToGroup'] == true,
      audienceMode: (json['audienceMode'] ?? '').toString(),
      grade: (json['grade'] ?? '').toString(),
      meetingGroup: meetingGroupRaw is Map<String, dynamic>
          ? (meetingGroupRaw['_id'] ?? meetingGroupRaw['id'] ?? '').toString()
          : (meetingGroupRaw ?? '').toString(),
      completedCount: completionsList.length,
      completions: completionsList,
    );
  }
}

class TaskCompletionModel {
  final String studentName;
  final String completionNote;
  final String completedAt;

  const TaskCompletionModel({
    required this.studentName,
    required this.completionNote,
    required this.completedAt,
  });

  factory TaskCompletionModel.fromJson(Map<String, dynamic> json) {
    final student = json['student'] is Map<String, dynamic>
        ? Map<String, dynamic>.from(json['student'] as Map<String, dynamic>)
        : const <String, dynamic>{};
    return TaskCompletionModel(
      studentName: (student['name'] ?? student['username'] ?? 'طالب')
          .toString(),
      completionNote: (json['completionNote'] ?? '').toString(),
      completedAt: (json['completedAt'] ?? '').toString(),
    );
  }
}
