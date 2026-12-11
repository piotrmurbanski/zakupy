import 'package:flutter/material.dart';

/// Full-width primary action pinned above the system gesture area.
class BottomActionBar extends StatelessWidget {
  const BottomActionBar({
    required this.label,
    required this.onPressed,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      minimum: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
        child: FilledButton.icon(
          onPressed: onPressed,
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(60)),
          icon: const Icon(Icons.add),
          label: Text(label),
        ),
      ),
    );
  }
}
