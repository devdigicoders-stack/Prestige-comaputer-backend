const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

const isProductReadyForSale = (product) => {
  const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  const commonDetailsAreComplete =
    hasText(product.sku) &&
    ['Brand-New', 'Pre-Owned'].includes(product.condition) &&
    hasText(product.description) &&
    hasText(product.warrantyProvider) &&
    hasText(product.warranty) &&
    hasText(product.returnsTerms) &&
    hasText(product.boxContents) &&
    images.length >= 4;

  if (!commonDetailsAreComplete) return false;
  if (product.condition === 'Pre-Owned') {
    return (
      hasText(product.preOwnedGrade) &&
      hasText(product.testedCondition) &&
      hasText(product.knownDefects)
    );
  }
  return true;
};

module.exports = { isProductReadyForSale };
