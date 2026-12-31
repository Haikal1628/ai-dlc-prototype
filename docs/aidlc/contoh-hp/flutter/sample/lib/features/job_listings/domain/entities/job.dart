import 'package:equatable/equatable.dart';

class Job extends Equatable {
  const Job({
    required this.id,
    required this.title,
    required this.company,
    required this.city,
    required this.remote,
  });

  final String id;
  final String title;
  final String company;
  final String city;
  final bool remote;

  @override
  List<Object?> get props => [id, title, company, city, remote];
}
