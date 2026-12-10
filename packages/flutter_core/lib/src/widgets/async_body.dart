import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../tokens.dart';
import 'basics.dart';

/// Loads [loader] once and renders loading / error / data states.
class AsyncBody<T> extends StatefulWidget {
  const AsyncBody({
    super.key,
    required this.loader,
    required this.builder,
    this.errorStyle,
  });

  final Future<T> Function() loader;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;

  /// Optional text style for the error message (Reporter uses custom type).
  final TextStyle? errorStyle;

  @override
  State<AsyncBody<T>> createState() => _AsyncBodyState<T>();
}

class _AsyncBodyState<T> extends State<AsyncBody<T>> {
  late Future<T> _f = widget.loader();

  Future<void> _reload() async {
    final next = widget.loader();
    setState(() => _f = next);
    try {
      await next;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<T>(
      future: _f,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator(color: InfactsColors.brand));
        }
        if (snap.hasError) {
          final message = snap.error is ApiException
              ? (snap.error as ApiException).message
              : 'Something went wrong.';
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.cloud_off, size: 40, color: InfactsColors.grey400),
                  const SizedBox(height: 12),
                  Text(
                    message,
                    textAlign: TextAlign.center,
                    style: widget.errorStyle,
                  ),
                  const SizedBox(height: 16),
                  InfactsButton.secondary(label: 'Try again', onPressed: _reload, expanded: false),
                ],
              ),
            ),
          );
        }
        return widget.builder(context, snap.data as T, _reload);
      },
    );
  }
}
