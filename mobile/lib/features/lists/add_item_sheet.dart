import 'package:flutter/material.dart';

import '../../core/models/item_icon.dart';
import '../../core/network/api_client.dart';

/// Result of the add sheet when the user wants the full item editor.
class AddItemSheetMoreOptions {
  const AddItemSheetMoreOptions(this.name);

  final String name;
}

/// Bottom sheet for adding products quickly: type a name or tap a frequent
/// product. It stays open so several products can be added in a row.
class AddItemSheet extends StatefulWidget {
  const AddItemSheet({
    required this.suggestions,
    required this.onAddName,
    required this.onAddSuggestion,
    required this.onDeleteSuggestion,
    super.key,
  });

  final List<ItemSuggestion> suggestions;
  final Future<void> Function(String name) onAddName;
  final Future<void> Function(ItemSuggestion suggestion) onAddSuggestion;
  final Future<bool> Function(ItemSuggestion suggestion) onDeleteSuggestion;

  @override
  State<AddItemSheet> createState() => _AddItemSheetState();
}

class _AddItemSheetState extends State<AddItemSheet> {
  final TextEditingController _nameController = TextEditingController();
  final FocusNode _nameFocus = FocusNode();
  late final List<ItemSuggestion> _suggestions = List.of(widget.suggestions);
  final Map<String, int> _addedCounts = <String, int>{};

  @override
  void dispose() {
    _nameController.dispose();
    _nameFocus.dispose();
    super.dispose();
  }

  void _submitName() {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      return;
    }

    _nameController.clear();
    _nameFocus.requestFocus();
    widget.onAddName(name);
  }

  void _addSuggestion(ItemSuggestion suggestion) {
    setState(() {
      _addedCounts.update(suggestion.id, (count) => count + 1,
          ifAbsent: () => 1);
    });
    widget.onAddSuggestion(suggestion);
  }

  Future<void> _deleteSuggestion(ItemSuggestion suggestion) async {
    final deleted = await widget.onDeleteSuggestion(suggestion);
    if (!deleted || !mounted) {
      return;
    }

    setState(() {
      _suggestions.removeWhere((entry) => entry.id == suggestion.id);
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SafeArea(
        top: false,
        minimum: const EdgeInsets.only(bottom: 16),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _nameController,
                      focusNode: _nameFocus,
                      autofocus: true,
                      textInputAction: TextInputAction.done,
                      textCapitalization: TextCapitalization.sentences,
                      style: theme.textTheme.titleMedium,
                      decoration: const InputDecoration(
                        hintText: 'Co dodać?',
                        contentPadding: EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 18,
                        ),
                      ),
                      onSubmitted: (_) => _submitName(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: _submitName,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(64, 56),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                    child: const Text('Dodaj'),
                  ),
                ],
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(
                    AddItemSheetMoreOptions(_nameController.text.trim()),
                  ),
                  child: const Text('Ilość, kategoria, komentarz…'),
                ),
              ),
              if (_suggestions.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'CZĘSTO KUPOWANE',
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.8,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Przytrzymaj, aby usunąć podpowiedź.',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                GridView.count(
                  crossAxisCount: 2,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  childAspectRatio: 3.2,
                  children: [
                    for (final suggestion in _suggestions)
                      _SuggestionTile(
                        suggestion: suggestion,
                        addedCount: _addedCounts[suggestion.id] ?? 0,
                        onTap: () => _addSuggestion(suggestion),
                        onLongPress: () => _deleteSuggestion(suggestion),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SuggestionTile extends StatelessWidget {
  const _SuggestionTile({
    required this.suggestion,
    required this.addedCount,
    required this.onTap,
    required this.onLongPress,
  });

  final ItemSuggestion suggestion;
  final int addedCount;
  final VoidCallback onTap;
  final VoidCallback onLongPress;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final iconOption = itemIconOptionForKey(suggestion.iconKey);
    final comment = suggestion.comment?.trim() ?? '';
    final label =
        comment.isEmpty ? suggestion.name : '${suggestion.name} • $comment';

    return Material(
      color: addedCount > 0 ? colors.primaryContainer : colors.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        onLongPress: onLongPress,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Row(
            children: [
              Tooltip(
                message: iconOption.label,
                child: buildItemIconBadge(iconOption, size: 28),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w500,
                    color: addedCount > 0
                        ? colors.onPrimaryContainer
                        : colors.onSurface,
                  ),
                ),
              ),
              if (addedCount > 0)
                Text(
                  '+$addedCount',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w800,
                    color: colors.onPrimaryContainer,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
