import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/status_pill.dart';

/// The register / checkout screen — the "POS version" of DELVE Sphere.
/// One widget tree, three shells: a narrow width collapses the cart into a
/// bottom sheet (phone hand-off register); >=700px shows catalog and cart
/// side by side (desktop back-office or dedicated POS terminal hardware).
/// Layout adapts to available width, not to platform.
class PosRegisterScreen extends StatefulWidget {
  final PosTerminal terminal;
  const PosRegisterScreen({super.key, required this.terminal});

  @override
  State<PosRegisterScreen> createState() => _PosRegisterScreenState();
}

class _PosRegisterScreenState extends State<PosRegisterScreen> {
  late final List<PosProduct> _catalog = MockData.productsFor(widget.terminal.vertical);
  final Map<String, int> _cart = {};
  String? _categoryFilter;
  late final TextEditingController _referenceController = TextEditingController(text: _defaultReference);

  String get _defaultReference {
    switch (widget.terminal.vertical) {
      case PosVertical.restaurant:
        return 'Table 1';
      case PosVertical.retail:
        return 'Walk-in';
      case PosVertical.industrial:
        return 'Work order #';
    }
  }

  @override
  void dispose() {
    _referenceController.dispose();
    super.dispose();
  }

  List<String> get _categories => _catalog.map((p) => p.category).toSet().toList();

  List<PosProduct> get _visibleProducts =>
      _categoryFilter == null ? _catalog : _catalog.where((p) => p.category == _categoryFilter).toList();

  double get _total => _cart.entries.fold(0.0, (sum, e) {
        final product = _catalog.firstWhere((p) => p.id == e.key);
        return sum + product.price * e.value;
      });

  int get _itemCount => _cart.values.fold(0, (a, b) => a + b);

  void _addToCart(PosProduct product) {
    setState(() => _cart[product.id] = (_cart[product.id] ?? 0) + 1);
  }

  void _decrement(PosProduct product) {
    setState(() {
      final qty = (_cart[product.id] ?? 0) - 1;
      if (qty <= 0) {
        _cart.remove(product.id);
      } else {
        _cart[product.id] = qty;
      }
    });
  }

  Future<void> _checkout() async {
    if (_cart.isEmpty) return;
    final total = _total;
    final method = await showModalBottomSheet<PaymentMethod>(
      context: context,
      backgroundColor: AppColors.surfaceRaised,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (_) => _PaymentSheet(total: total, currency: widget.terminal.currency),
    );
    if (method == null || !mounted) return;
    setState(() => _cart.clear());
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: AppColors.surfaceRaised,
        content: Text(
          'Sale complete · ${MockData.formatMoney(total, widget.terminal.currency)} via ${method.label}',
          style: AppTextStyles.body,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final terminal = widget.terminal;
    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(
        title: Text(terminal.name),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Center(child: StatusPill(label: terminal.status.label, color: terminal.status.color)),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            _ContextBar(terminal: terminal, controller: _referenceController),
            _CategoryChips(
              categories: _categories,
              selected: _categoryFilter,
              onSelected: (c) => setState(() => _categoryFilter = c),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final catalog = _ProductGrid(
                    products: _visibleProducts,
                    quantities: _cart,
                    currency: terminal.currency,
                    onTap: _addToCart,
                  );
                  if (constraints.maxWidth >= 700) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(flex: 3, child: catalog),
                        Container(width: 1, color: AppColors.surfaceBorder),
                        SizedBox(
                          width: 340,
                          child: _CartPanel(
                            catalog: _catalog,
                            cart: _cart,
                            currency: terminal.currency,
                            total: _total,
                            onIncrement: _addToCart,
                            onDecrement: _decrement,
                            onCheckout: _checkout,
                          ),
                        ),
                      ],
                    );
                  }
                  return catalog;
                },
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: LayoutBuilder(
        builder: (context, constraints) {
          if (constraints.maxWidth >= 700 || _itemCount == 0) return const SizedBox.shrink();
          return _CartBar(
            itemCount: _itemCount,
            total: _total,
            currency: terminal.currency,
            onTap: () => showModalBottomSheet(
              context: context,
              backgroundColor: AppColors.abyss,
              isScrollControlled: true,
              shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
              builder: (_) => DraggableScrollableSheet(
                initialChildSize: 0.7,
                minChildSize: 0.4,
                maxChildSize: 0.92,
                expand: false,
                builder: (sheetContext, scrollController) => _CartPanel(
                  catalog: _catalog,
                  cart: _cart,
                  currency: terminal.currency,
                  total: _total,
                  onIncrement: _addToCart,
                  onDecrement: _decrement,
                  onCheckout: () {
                    Navigator.of(sheetContext).pop();
                    _checkout();
                  },
                  scrollController: scrollController,
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ContextBar extends StatelessWidget {
  final PosTerminal terminal;
  final TextEditingController controller;
  const _ContextBar({required this.terminal, required this.controller});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
      child: Row(
        children: [
          Icon(terminal.vertical.icon, size: 18, color: AppColors.delveTeal),
          const SizedBox(width: 8),
          Text('${terminal.vertical.contextLabel}:', style: AppTextStyles.bodyMuted),
          const SizedBox(width: 8),
          Expanded(
            child: TextField(
              controller: controller,
              style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
              decoration: const InputDecoration(isDense: true, border: InputBorder.none),
            ),
          ),
          Icon(terminal.formFactor.icon, size: 14, color: AppColors.signalGrey),
          const SizedBox(width: 4),
          Text(terminal.formFactor.label, style: AppTextStyles.caption),
        ],
      ),
    );
  }
}

class _CategoryChips extends StatelessWidget {
  final List<String> categories;
  final String? selected;
  final ValueChanged<String?> onSelected;
  const _CategoryChips({required this.categories, required this.selected, required this.onSelected});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 20),
        children: [
          _chip('All', selected == null, () => onSelected(null)),
          const SizedBox(width: 8),
          for (final c in categories) ...[
            _chip(c, selected == c, () => onSelected(c)),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }

  Widget _chip(String label, bool isSelected, VoidCallback onTap) {
    return ChoiceChip(
      label: Text(label),
      selected: isSelected,
      onSelected: (_) => onTap(),
      backgroundColor: AppColors.surface,
      selectedColor: AppColors.delveTeal.withValues(alpha: 0.2),
      labelStyle: AppTextStyles.caption.copyWith(color: isSelected ? AppColors.delveTeal : AppColors.textPrimary),
      side: BorderSide(color: isSelected ? AppColors.delveTeal : AppColors.surfaceBorder),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
    );
  }
}

class _ProductGrid extends StatelessWidget {
  final List<PosProduct> products;
  final Map<String, int> quantities;
  final String currency;
  final ValueChanged<PosProduct> onTap;
  const _ProductGrid({required this.products, required this.quantities, required this.currency, required this.onTap});

  @override
  Widget build(BuildContext context) {
    if (products.isEmpty) {
      return const Center(child: Text('No products in this category.', style: AppTextStyles.bodyMuted));
    }
    return GridView.builder(
      padding: const EdgeInsets.all(20),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 1.3,
      ),
      itemCount: products.length,
      itemBuilder: (context, i) {
        final product = products[i];
        final qty = quantities[product.id] ?? 0;
        return Material(
          color: qty > 0 ? AppColors.deepCurrent.withValues(alpha: 0.35) : AppColors.surface,
          borderRadius: BorderRadius.circular(18),
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: () => onTap(product),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: qty > 0 ? AppColors.delveTeal.withValues(alpha: 0.5) : AppColors.surfaceBorder),
              ),
              child: Stack(
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        product.name,
                        style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            MockData.formatMoney(product.price, currency),
                            style: AppTextStyles.caption.copyWith(color: AppColors.delveTeal, fontWeight: FontWeight.w700),
                          ),
                          if (product.stock != null)
                            Text('${product.stock} in stock', style: AppTextStyles.caption),
                        ],
                      ),
                    ],
                  ),
                  if (qty > 0)
                    Positioned(
                      top: 0,
                      right: 0,
                      child: Container(
                        width: 22,
                        height: 22,
                        decoration: const BoxDecoration(color: AppColors.delveTeal, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: Text('$qty', style: AppTextStyles.caption.copyWith(color: AppColors.abyss, fontWeight: FontWeight.w800)),
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _CartPanel extends StatelessWidget {
  final List<PosProduct> catalog;
  final Map<String, int> cart;
  final String currency;
  final double total;
  final ValueChanged<PosProduct> onIncrement;
  final ValueChanged<PosProduct> onDecrement;
  final VoidCallback onCheckout;
  final ScrollController? scrollController;

  const _CartPanel({
    required this.catalog,
    required this.cart,
    required this.currency,
    required this.total,
    required this.onIncrement,
    required this.onDecrement,
    required this.onCheckout,
    this.scrollController,
  });

  @override
  Widget build(BuildContext context) {
    final entries = cart.entries.toList();
    return Container(
      color: AppColors.surfaceRaised,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Order', style: AppTextStyles.title),
                Text('${cart.values.fold(0, (a, b) => a + b)} items', style: AppTextStyles.bodyMuted),
              ],
            ),
          ),
          Expanded(
            child: entries.isEmpty
                ? const Center(
                    child: Text(
                      'Cart is empty.\nTap a product to add it.',
                      textAlign: TextAlign.center,
                      style: AppTextStyles.bodyMuted,
                    ),
                  )
                : ListView.separated(
                    controller: scrollController,
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    itemCount: entries.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, i) {
                      final product = catalog.firstWhere((p) => p.id == entries[i].key);
                      final qty = entries[i].value;
                      return Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(product.name, style: AppTextStyles.body),
                                Text(MockData.formatMoney(product.price * qty, currency), style: AppTextStyles.bodyMuted),
                              ],
                            ),
                          ),
                          _QtyStepper(
                            qty: qty,
                            onIncrement: () => onIncrement(product),
                            onDecrement: () => onDecrement(product),
                          ),
                        ],
                      );
                    },
                  ),
          ),
          Container(
            padding: const EdgeInsets.all(20),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: AppColors.surfaceBorder))),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Total', style: AppTextStyles.title),
                    Text(
                      MockData.formatMoney(total, currency),
                      style: AppTextStyles.headline.copyWith(fontSize: 20, color: AppColors.delveTeal),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: entries.isEmpty ? null : onCheckout,
                    style: FilledButton.styleFrom(
                      backgroundColor: AppColors.delveTeal,
                      foregroundColor: AppColors.abyss,
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                    ),
                    child: const Text('Charge', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _QtyStepper extends StatelessWidget {
  final int qty;
  final VoidCallback onIncrement;
  final VoidCallback onDecrement;
  const _QtyStepper({required this.qty, required this.onIncrement, required this.onDecrement});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _stepButton(Icons.remove, onDecrement),
        SizedBox(
          width: 28,
          child: Text('$qty', textAlign: TextAlign.center, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700)),
        ),
        _stepButton(Icons.add, onIncrement),
      ],
    );
  }

  Widget _stepButton(IconData icon, VoidCallback onTap) {
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: onTap,
      child: Container(
        width: 28,
        height: 28,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: AppColors.surface,
          border: Border.all(color: AppColors.surfaceBorder),
        ),
        child: Icon(icon, size: 15, color: AppColors.textPrimary),
      ),
    );
  }
}

class _CartBar extends StatelessWidget {
  final int itemCount;
  final double total;
  final String currency;
  final VoidCallback onTap;
  const _CartBar({required this.itemCount, required this.total, required this.currency, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
        child: Material(
          color: AppColors.delveTeal,
          borderRadius: BorderRadius.circular(999),
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    '$itemCount item${itemCount == 1 ? '' : 's'} · View cart',
                    style: AppTextStyles.body.copyWith(color: AppColors.abyss, fontWeight: FontWeight.w800),
                  ),
                  Text(
                    MockData.formatMoney(total, currency),
                    style: AppTextStyles.body.copyWith(color: AppColors.abyss, fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PaymentSheet extends StatelessWidget {
  final double total;
  final String currency;
  const _PaymentSheet({required this.total, required this.currency});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Charge ${MockData.formatMoney(total, currency)}', style: AppTextStyles.title),
            const SizedBox(height: 16),
            for (final method in PaymentMethod.values) ...[
              _methodTile(context, method),
              const SizedBox(height: 10),
            ],
          ],
        ),
      ),
    );
  }

  Widget _methodTile(BuildContext context, PaymentMethod method) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => Navigator.of(context).pop(method),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.surfaceBorder),
          ),
          child: Row(
            children: [
              Icon(method.icon, color: AppColors.delveTeal),
              const SizedBox(width: 12),
              Text(method.label, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700)),
            ],
          ),
        ),
      ),
    );
  }
}
