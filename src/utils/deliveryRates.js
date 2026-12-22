function normalize(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function getDeliveryQuote(area, zone) {
  let rates
  try {
    rates = JSON.parse(process.env.QATAR_DELIVERY_ZONES || '{}')
  } catch {
    throw new Error('QATAR_DELIVERY_ZONES must contain valid JSON');
  }

  const key = `${normalize(area)}:${normalize(zone)}`
  const entry = Object.entries(rates).find(([candidate]) => normalize(candidate) === key)
  if (!entry) return null
  if (!Number.isFinite(Number(entry[1]?.fee)) || Number(entry[1].fee) < 0 ||
      typeof entry[1]?.window !== 'string' || !entry[1].window.trim()) {
    throw new Error('Configured delivery zones must include a valid fee and estimated window')
  }
  return {
    area: String(area).trim(),
    zone: String(zone).trim(),
    fee: Number(entry[1].fee),
    window: entry[1].window.trim(),
  }
}

module.exports = { getDeliveryQuote };
