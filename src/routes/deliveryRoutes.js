const express = require('express');
const { getDeliveryQuote } = require('../utils/deliveryRates');

const router = express.Router();

router.get('/quote', (req, res, next) => {
  try {
    const quote = getDeliveryQuote(req.query.area, req.query.zone);
    if (!quote) return res.status(404).json({ success: false, message: 'Delivery is not available for this area and zone' });
    return res.json({ success: true, data: quote });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
