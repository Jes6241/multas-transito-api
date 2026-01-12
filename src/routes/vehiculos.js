const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/vehiculos/:placa
router.get('/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { data: vehiculo, error } = await supabase
      .from('vehiculos')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .single();

    if (error || !vehiculo) {
      return res.status(404).json({ success: false, message: 'Vehículo no encontrado' });
    }
    res.json({ success: true, vehiculo });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/vehiculos/:placa - Actualizar o crear vehículo
router.put('/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { marca, modelo, anio, color, numero_serie, tipo_vehiculo } = req.body;

    // Buscar si el vehículo existe
    const { data: vehiculoExistente } = await supabase
      .from('vehiculos')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .single();

    if (vehiculoExistente) {
      // Actualizar vehículo existente
      const { data, error } = await supabase
        .from('vehiculos')
        .update({
          marca: marca || vehiculoExistente.marca,
          modelo: modelo || vehiculoExistente.modelo,
          anio: anio || vehiculoExistente.anio,
          color: color || vehiculoExistente.color,
          numero_serie: numero_serie || vehiculoExistente.numero_serie,
          tipo_vehiculo: tipo_vehiculo || vehiculoExistente.tipo_vehiculo,
        })
        .eq('placa', placa.toUpperCase())
        .select()
        .single();

      if (error) throw error;

      res.json({ 
        success: true, 
        message: 'Vehículo actualizado',
        vehiculo: data 
      });
    } else {
      // Crear nuevo vehículo
      const { data, error } = await supabase
        .from('vehiculos')
        .insert({
          placa: placa.toUpperCase(),
          marca,
          modelo,
          anio,
          color,
          numero_serie,
          tipo_vehiculo: tipo_vehiculo || 'automovil',
        })
        .select()
        .single();

      if (error) throw error;

      res.json({ 
        success: true, 
        message: 'Vehículo creado',
        vehiculo: data 
      });
    }
  } catch (error) {
    console.error('Error actualizando vehículo:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// GET /api/vehiculos/:placa/historial
router.get('/:placa/historial', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id, placa, marca, modelo, color')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({
        success: true,
        encontrado: false,
        placa: placa.toUpperCase(),
        multas: [],
        total: 0,
        pendientes: 0,
        montoTotal: 0,
      });
    }

    const { data: multas, error } = await supabase
      .from('multas')
      .select('*')
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const pendientes = multas.filter(m => m.estatus === 'pendiente').length;
    const montoTotal = multas
      .filter(m => m.estatus === 'pendiente')
      .reduce((sum, m) => sum + (m.monto_final || 0), 0);

    res.json({
      success: true,
      encontrado: true,
      vehiculo,
      multas,
      total: multas.length,
      pendientes,
      montoTotal,
      ultimaMulta: multas[0] ? {
        tipo: multas[0].tipo_infraccion,
        fecha: multas[0].created_at,
        monto: multas[0].monto_final,
      } : null,
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
