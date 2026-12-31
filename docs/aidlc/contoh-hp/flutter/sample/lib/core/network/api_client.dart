import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:job_board/core/error/app_exception.dart';

/// Reads from the API. Whatever goes wrong leaves here as an [AppException].
class ApiClient {
  const ApiClient(this._client, this._base);

  final http.Client _client;
  final Uri _base;

  /// Without a slash at its end [Uri.resolve] drops the last part of a path.
  Uri _address(String path) {
    final base = _base.path.endsWith('/')
        ? _base
        : _base.replace(path: '${_base.path}/');
    return base.resolve(path);
  }

  Future<Object?> get(String path) async {
    if (!_base.hasAuthority) {
      throw const AppException('This app was built without API_URL.');
    }
    try {
      final answer = await _client
          .get(_address(path))
          .timeout(const Duration(seconds: 15));
      if (answer.statusCode != 200) {
        throw AppException('The server answered ${answer.statusCode}.');
      }
      return jsonDecode(utf8.decode(answer.bodyBytes));
    } on AppException {
      rethrow;
    } on http.ClientException {
      throw const AppException('No connection. Check the internet.');
    } on TimeoutException {
      throw const AppException('The server took too long to answer.');
    } on FormatException {
      throw const AppException('The answer of the server cannot be read.');
    } on Object {
      // Such as a certificate that is refused. Without this the page would
      // load for ever.
      throw const AppException('The server cannot be reached.');
    }
  }
}
