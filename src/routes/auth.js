const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const { data: usuario, error } = await supabase
      .from('usuarios')
      .select('*')
      .eq('email', email)
      .eq('password', password)
      .single();

    if (error || !usuario) {
      return res.status(401).json({ success: false, message: 'Credenciales incorrectas' });
    }

    res.json({
      success: true,
      user: {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
      },
      token: `token_${usuario.id}_${Date.now()}`,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { nombre, email, password } = req.body;
    const { data: existente } = await supabase
      .from('usuarios')
      .select('id')
      .eq('email', email)
      .single();

    if (existente) {
      return res.status(400).json({ success: false, message: 'El email ya está registrado' });
    }

    const { data: usuario, error } = await supabase
      .from('usuarios')
      .insert({ nombre, email, password, rol: 'ciudadano', activo: true })
      .select()
      .single();

    if (error) throw error;
    res.json({ success: true, user: usuario });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
