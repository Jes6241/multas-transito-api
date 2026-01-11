const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/parquimetros/:placa
router.get('/:placa', async (req, res) => {
  try {
    const { placa } = req.params;

    console.log(`\n🅿️ Verificando parquímetro para: ${placa.toUpperCase()}`);

    const { data: registro, error } = await supabase
      .from('parquimetros')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error || !registro) {
      return res.json({
        success: true,
        encontrado: false,
        mensaje: 'No se encontró registro de pago para esta placa',
        placa: placa.toUpperCase(),
      });
    }

    const ahora = new Date();
    const horaFin = new Date(registro.hora_fin);

    const tiempoRestanteMs = horaFin - ahora;
    const tiempoRestanteMin = Math.floor(tiempoRestanteMs / 60000);

    const expirado = tiempoRestanteMs <= 0;
    const tiempoExpiradoMin = expirado ? Math.abs(tiempoRestanteMin) : 0;

    const formatearTiempo = (minutos) => {
      const hrs = Math.floor(Math.abs(minutos) / 60);
      const mins = Math.abs(minutos) % 60;
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
    };

    res.json({
      success: true,
      encontrado: true,
      placa: registro.placa,
      zona: registro.zona,
      ubicacion: registro.ubicacion,
      tiempo_pagado: registro.tiempo_pagado,
      monto_pagado: registro.monto,
      hora_inicio: registro.hora_inicio,
      hora_fin: registro.hora_fin,
      expirado: expirado,
      tiempo_restante: expirado ? null : formatearTiempo(tiempoRestanteMin),
      tiempo_restante_min: expirado ? 0 : tiempoRestanteMin,
      tiempo_expirado: expirado ? formatearTiempo(tiempoExpiradoMin) : null,
      tiempo_expirado_min: tiempoExpiradoMin,
      estatus: expirado ? 'expirado' : 'activo',
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/parquimetros
router.post('/', async (req, res) => {
  try {
    const { placa, zona, ubicacion, tiempo_minutos, monto } = req.body;

    const horaInicio = new Date();
    const horaFin = new Date(horaInicio.getTime() + (tiempo_minutos * 60000));

    const { data, error } = await supabase
      .from('parquimetros')
      .insert({
        placa: placa.toUpperCase(),
        zona: zona || 'Centro',
        ubicacion: ubicacion || '',
        tiempo_pagado: tiempo_minutos,
        monto: monto || (tiempo_minutos / 60) * 10,
        hora_inicio: horaInicio.toISOString(),
        hora_fin: horaFin.toISOString(),
        estatus: 'activo',
      })
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      mensaje: 'Pago registrado',
      registro: data,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
