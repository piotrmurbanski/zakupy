import 'dart:async';

import 'package:flutter/widgets.dart';

/// Refreshes data periodically, but only while the app is visible.
/// After returning to the app it refreshes immediately.
mixin PeriodicRefresh<T extends StatefulWidget> on State<T> {
  static const refreshInterval = Duration(seconds: 30);

  Timer? _refreshTimer;
  AppLifecycleListener? _lifecycleListener;

  /// Called on every periodic tick and when the app becomes visible again.
  void onPeriodicRefresh();

  void startPeriodicRefresh() {
    _lifecycleListener ??= AppLifecycleListener(
      onShow: () {
        if (!mounted) {
          return;
        }
        onPeriodicRefresh();
        _startTimer();
      },
      onHide: _stopTimer,
    );
    _startTimer();
  }

  void _startTimer() {
    _stopTimer();
    _refreshTimer = Timer.periodic(refreshInterval, (_) {
      if (mounted) {
        onPeriodicRefresh();
      }
    });
  }

  void _stopTimer() {
    _refreshTimer?.cancel();
    _refreshTimer = null;
  }

  @override
  void dispose() {
    _stopTimer();
    _lifecycleListener?.dispose();
    super.dispose();
  }
}
