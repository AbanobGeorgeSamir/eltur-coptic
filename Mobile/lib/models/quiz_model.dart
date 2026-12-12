int _parseInt(Object? v) {
  if (v is num) return v.toInt();
  return int.tryParse(v?.toString() ?? '') ?? 0;
}

class QuizQuestion {
  final String questionText;
  final List<String> options;
  final int correctAnswerIndex;

  QuizQuestion({
    required this.questionText,
    required this.options,
    required this.correctAnswerIndex,
  });

  factory QuizQuestion.fromJson(Map<String, dynamic> json) {
    final rawOptions = json['options'];
    final rawAnswer = json['answerIndex'] ?? json['correctAnswerIndex'];
    return QuizQuestion(
      questionText: (json['prompt'] ?? json['questionText'] ?? '').toString(),
      options: rawOptions is List
          ? rawOptions
              .where((option) => option != null)
              .map((option) => option.toString())
              .toList()
          : const <String>[],
      correctAnswerIndex: rawAnswer is num
          ? rawAnswer.toInt()
          : (int.tryParse(rawAnswer?.toString() ?? '') ?? -1),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'prompt': questionText,
      'options': options,
      'answerIndex': correctAnswerIndex,
    };
  }
}

class QuizModel {
  final String id;
  final String title;
  final String description;
  final List<QuizQuestion> questions;
  final bool published;
  final String audienceMode;
  final String grade;
  final String meetingGroup;

  QuizModel({
    required this.id,
    required this.title,
    required this.description,
    required this.questions,
    required this.published,
    required this.audienceMode,
    required this.grade,
    required this.meetingGroup,
  });

  factory QuizModel.fromJson(Map<String, dynamic> json) {
    final qList = json['questions'] as List? ?? const [];
    final meetingGroupRaw = json['meetingGroup'];
    return QuizModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      questions: qList
          .whereType<Map<String, dynamic>>()
          .map((q) => QuizQuestion.fromJson(Map<String, dynamic>.from(q)))
          .toList(),
      published: json['published'] == true,
      audienceMode: (json['audienceMode'] ?? '').toString(),
      grade: (json['grade'] ?? '').toString(),
      meetingGroup: meetingGroupRaw is Map<String, dynamic>
          ? (meetingGroupRaw['_id'] ?? meetingGroupRaw['id'] ?? '').toString()
          : (meetingGroupRaw ?? '').toString(),
    );
  }
}

class QuizAttemptModel {
  final String id;
  final String quizId;
  final String quizTitle;
  final int score;
  final int total;
  final String submittedAt;

  QuizAttemptModel({
    required this.id,
    required this.quizId,
    required this.quizTitle,
    required this.score,
    required this.total,
    required this.submittedAt,
  });

  factory QuizAttemptModel.fromJson(Map<String, dynamic> json) {
    final quiz = json['quiz'];
    final qTitle = quiz is Map<String, dynamic> && quiz['title'] != null
        ? quiz['title'].toString()
        : 'اختبار كنسي';
    final qId = quiz is Map<String, dynamic>
        ? (quiz['_id'] ?? quiz['id'] ?? '').toString()
        : (quiz ?? json['quizId'] ?? '').toString();
    return QuizAttemptModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      quizId: qId,
      quizTitle: qTitle,
      score: _parseInt(json['score']),
      total: _parseInt(json['total']),
      submittedAt: (json['submittedAt'] ?? '').toString(),
    );
  }
}

class QuizResultModel {
  final String id;
  final String studentName;
  final String studentUsername;
  final int score;
  final int total;
  final String submittedAt;

  const QuizResultModel({
    required this.id,
    required this.studentName,
    required this.studentUsername,
    required this.score,
    required this.total,
    required this.submittedAt,
  });

  factory QuizResultModel.fromJson(Map<String, dynamic> json) {
    final student = json['student'] is Map<String, dynamic>
        ? Map<String, dynamic>.from(json['student'] as Map<String, dynamic>)
        : const <String, dynamic>{};
    return QuizResultModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      studentName: (student['name'] ?? '').toString(),
      studentUsername: (student['username'] ?? '').toString(),
      score: _parseInt(json['score']),
      total: _parseInt(json['total']),
      submittedAt: (json['submittedAt'] ?? '').toString(),
    );
  }

  String get displayName => studentName.isNotEmpty
      ? studentName
      : (studentUsername.isNotEmpty ? studentUsername : '—');
}
