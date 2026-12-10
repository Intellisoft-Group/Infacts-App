import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../tokens.dart';

/// In-feed VIDEO ad player — muted by default, tap to play/pause.
class InlineAdVideo extends StatefulWidget {
  const InlineAdVideo({
    super.key,
    required this.url,
    this.poster,
    this.onFallbackOpen,
    this.onCompleted,
  });

  final String url;
  final String? poster;
  final VoidCallback? onFallbackOpen;

  /// Fired once when playback first reaches ≥ 90% (completed view).
  final VoidCallback? onCompleted;

  @override
  State<InlineAdVideo> createState() => _InlineAdVideoState();
}

class _InlineAdVideoState extends State<InlineAdVideo> {
  VideoPlayerController? _ctl;
  bool _ready = false;
  bool _failed = false;
  bool _muted = true;
  bool _busy = false;
  bool _completedFired = false;

  @override
  void dispose() {
    _ctl?.removeListener(_onTick);
    _ctl?.dispose();
    super.dispose();
  }

  void _onTick() {
    final c = _ctl;
    if (c == null || _completedFired || !c.value.isInitialized) return;
    final total = c.value.duration.inMilliseconds;
    if (total <= 0) return;
    final t = c.value.position.inMilliseconds / total;
    if (t >= 0.9) {
      _completedFired = true;
      widget.onCompleted?.call();
    }
  }

  Future<void> _ensurePlaying() async {
    if (_busy) return;
    if (_ctl != null && _ready) {
      if (_ctl!.value.isPlaying) {
        await _ctl!.pause();
      } else {
        await _ctl!.play();
      }
      if (mounted) setState(() {});
      return;
    }
    setState(() => _busy = true);
    try {
      final c = VideoPlayerController.networkUrl(Uri.parse(widget.url));
      await c.initialize();
      await c.setLooping(true);
      await c.setVolume(0);
      c.addListener(_onTick);
      await c.play();
      if (!mounted) {
        c.removeListener(_onTick);
        await c.dispose();
        return;
      }
      setState(() {
        _ctl = c;
        _ready = true;
        _busy = false;
        _failed = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _failed = true;
      });
      widget.onFallbackOpen?.call();
    }
  }

  Future<void> _toggleMute() async {
    final c = _ctl;
    if (c == null || !_ready) return;
    _muted = !_muted;
    await c.setVolume(_muted ? 0 : 1);
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final c = _ctl;
    final playing = c != null && _ready && c.value.isPlaying;

    return Stack(
      fit: StackFit.expand,
      children: [
        if (c != null && _ready)
          FittedBox(
            fit: BoxFit.cover,
            child: SizedBox(
              width: c.value.size.width,
              height: c.value.size.height,
              child: VideoPlayer(c),
            ),
          )
        else if (widget.poster != null && widget.poster!.isNotEmpty)
          Image.network(widget.poster!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox.shrink())
        else
          const ColoredBox(color: Color(0xFF1A1C22)),
        // Tap to play / pause
        Positioned.fill(
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: _ensurePlaying,
              child: Center(
                child: _busy
                    ? const SizedBox(
                        width: 36,
                        height: 36,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                      )
                    : playing
                        ? const SizedBox.shrink()
                        : Container(
                            width: 76,
                            height: 76,
                            decoration: const BoxDecoration(
                              shape: BoxShape.circle,
                              color: Color(0xB314161C),
                            ),
                            child: Icon(
                              _failed ? Icons.open_in_new_rounded : Icons.play_arrow_rounded,
                              color: Colors.white,
                              size: 40,
                            ),
                          ),
              ),
            ),
          ),
        ),
        if (c != null && _ready) ...[
          Positioned(
            top: 14,
            right: 14,
            child: Material(
              color: const Color(0x73000000),
              shape: const CircleBorder(),
              child: IconButton(
                tooltip: _muted ? 'Unmute' : 'Mute',
                onPressed: _toggleMute,
                icon: Icon(
                  _muted ? Icons.volume_off_outlined : Icons.volume_up_outlined,
                  color: Colors.white,
                  size: 20,
                ),
              ),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            child: ValueListenableBuilder<VideoPlayerValue>(
              valueListenable: c,
              builder: (_, v, __) {
                final total = v.duration.inMilliseconds;
                final pos = v.position.inMilliseconds;
                final t = total <= 0 ? 0.0 : (pos / total).clamp(0.0, 1.0);
                return FractionallySizedBox(
                  alignment: Alignment.centerLeft,
                  widthFactor: t,
                  child: const ColoredBox(color: Colors.white),
                );
              },
            ),
          ),
        ],
        if (_failed)
          const Positioned(
            left: 16,
            right: 16,
            bottom: 48,
            child: Text(
              'Opening video…',
              textAlign: TextAlign.center,
              style: TextStyle(color: InfactsColors.grey200, fontSize: 12.5),
            ),
          ),
      ],
    );
  }
}
