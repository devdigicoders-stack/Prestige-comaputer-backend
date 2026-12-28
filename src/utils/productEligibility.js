const isProductReadyForSale = (product) => {
  if (!product) return false;
  if (product.status === 'Inactive' || product.isActive === false) return false;
  const price = Number(product.price);
  if (!Number.isFinite(price) || price <= 0) return false;
  return true;
};

module.exports = { isProductReadyForSale };
