const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/gruas
router.get('/', async (req, res) => {
  try {
    const { data: gruas, error } = await supabase.from('gruas').select('*').order('numero');
    if (error) throw error;
    res.json({ success: true, total: gruas?.length || 0, gruas: gruas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/gruas/disponibles
router.get('/disponibles', async (req, res) => {
  try {
    const { data: gruas, error } = await supabase
      .from('gruas')
      .select('*')
      .eq('disponible', true)
      .order('numero');
    if (error) throw error;
    res.json({ success: true, total: gruas?.length || 0, gruas: gruas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
