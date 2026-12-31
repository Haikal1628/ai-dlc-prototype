import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:job_board/core/error/app_exception.dart';

/// Reads from the API. Whatever goes wrong leaves here as an [AppException].
class ApiClient {
  const ApiClient(this._client, this._base);

  final http.Client _client;
  final Uri _base;

  Future<Object?> get(String path) async {
    if (!_base.hasAuthority) {
      throw const AppException('This app was built without API_URL.');
    }
    try {
      final answer = await _client
          .get(_base.resolve(path))
          .timeout(const Duration(seconds: 15));
      if (answer.statusCode != 200) {
        throw AppException('The server answered ${answer.statusCode}.');
      }
      return jsonDecode(utf8.decode(answer.bodyBytes));
    } on http.ClientException {
      throw const AppException('No connection. Check the internet.');
    } on TimeoutException {
      throw const AppException('The server took too long to answer.');
    } on FormatException {
      throw const AppException('The answer of the server cannot be read.');
    }
  }
}
