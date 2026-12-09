import 'package:flutter/material.dart';

class ZakupyLogo extends StatelessWidget {
  const ZakupyLogo({this.size = 88, this.showGlow = true, super.key});

  final double size;
  final bool showGlow;

  static const _assetPath = 'assets/branding/app-icon.png';

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(size * 0.22);

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(
            color: showGlow
                ? const Color(0xFF10B96B).withValues(alpha: 0.22)
                : Colors.black.withValues(alpha: 0.14),
            blurRadius: size * 0.18,
            offset: Offset(0, size * 0.08),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: Image.asset(
          _assetPath,
          width: size,
          height: size,
          fit: BoxFit.cover,
          filterQuality: FilterQuality.medium,
        ),
      ),
    );
  }
}
