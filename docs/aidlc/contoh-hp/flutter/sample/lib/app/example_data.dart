import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const exampleUrl = 'https://example.invalid/';

/// Answers like the API, with invented jobs, and never uses the network.
http.Client exampleClient() {
  return MockClient(
    (request) async => http.Response(
      jsonEncode(_jobs),
      200,
      headers: {'content-type': 'application/json; charset=utf-8'},
    ),
  );
}

const _jobs = [
  {
    'id': '1',
    'title': 'Warehouse planner',
    'company': 'Northwind Foods',
    'city': 'Bandung',
    'remote': false,
  },
  {
    'id': '2',
    'title': 'Support engineer',
    'company': 'Bluebird Software',
    'city': 'Jakarta',
    'remote': true,
  },
  {
    'id': '3',
    'title': 'Junior bookkeeper',
    'company': 'Harbour Clinic',
    'city': 'Surabaya',
    'remote': false,
  },
];
