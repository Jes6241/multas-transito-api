const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// =============================================
// ENDPOINTS PARA CIUDADANO
// =============================================

// GET /api/usuarios/:id/vehiculos - Vehículos del usuario
router.get('/:id/vehiculos', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Obtener las placas registradas del usuario
    const { data: usuarioVehiculos, error: errorUsuario } = await supabase
      .from('usuarios_vehiculos')
      .select('placa, alias')
      .eq('usuario_id', id);

    if (errorUsuario) throw errorUsuario;

    if (!usuarioVehiculos || usuarioVehiculos.length === 0) {
      return res.json({ success: true, vehiculos: [] });
    }

    // Obtener info de cada vehículo y contar multas pendientes
    const vehiculosConMultas = await Promise.all(
      usuarioVehiculos.map(async (uv) => {
        // Buscar info del vehículo
        const { data: vehiculo } = await supabase
          .from('vehiculos')
          .select('placa, marca, modelo, anio, color, tipo_vehiculo')
          .eq('placa', uv.placa)
          .single();

        // Contar multas pendientes
        const { count } = await supabase
          .from('multas')
          .select('*', { count: 'exact', head: true })
          .eq('placa', uv.placa)
          .eq('estatus', 'pendiente');

        return {
          placa: uv.placa,
          alias: uv.alias,
          marca: vehiculo?.marca || null,
          modelo: vehiculo?.modelo || null,
          anio: vehiculo?.anio || null,
          color: vehiculo?.color || null,
          tipo_vehiculo: vehiculo?.tipo_vehiculo || null,
          multas_pendientes: count || 0,
        };
      })
    );

    res.json({ success: true, vehiculos: vehiculosConMultas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/usuarios/:id/vehiculos - Agregar vehículo
router.post('/:id/vehiculos', async (req, res) => {
  try {
    const { id } = req.params;
    const { placa, alias } = req.body;

    const { data, error } = await supabase
      .from('usuarios_vehiculos')
      .insert({ usuario_id: id, placa: placa.toUpperCase(), alias })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(400).json({ success: false, message: 'Este vehículo ya está registrado' });
      }
      throw error;
    }

    res.json({ success: true, vehiculo: data });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE /api/usuarios/:id/vehiculos/:placa
router.delete('/:id/vehiculos/:placa', async (req, res) => {
  try {
    const { id, placa } = req.params;

    const { error } = await supabase
      .from('usuarios_vehiculos')
      .delete()
      .eq('usuario_id', id)
      .eq('placa', placa.toUpperCase());

    if (error) throw error;
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/usuarios/:id/multas - Multas del usuario
router.get('/:id/multas', async (req, res) => {
  try {
    const { id } = req.params;

    // Obtener las placas del usuario
    const { data: vehiculos } = await supabase
      .from('usuarios_vehiculos')
      .select('placa')
      .eq('usuario_id', id);

    const placas = vehiculos?.map(v => v.placa) || [];

    if (placas.length === 0) {
      return res.json({ success: true, multas: [] });
    }

    const { data: multas, error } = await supabase
      .from('multas')
      .select('*, vehiculos(placa, marca, modelo, color)')
      .in('placa', placas)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, multas: multas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/usuarios/:id/pagos - Pagos del usuario
router.get('/:id/pagos', async (req, res) => {
  try {
    const { id } = req.params;

    const { data: pagos, error } = await supabase
      .from('pagos')
      .select('*')
      .eq('usuario_id', id)
      .order('fecha_pago', { ascending: false });

    if (error) throw error;
    res.json({ success: true, pagos: pagos || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/usuarios/:id/impugnaciones - Impugnaciones del usuario
router.get('/:id/impugnaciones', async (req, res) => {
  try {
    const { id } = req.params;

    const { data: impugnaciones, error } = await supabase
      .from('impugnaciones')
      .select('*, multas(placa, tipo_infraccion, folio)')
      .eq('usuario_id', id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formateadas = (impugnaciones || []).map(imp => ({
      ...imp,
      placa: imp.multas?.placa,
      tipo_infraccion: imp.multas?.tipo_infraccion,
      folio_multa: imp.multas?.folio || imp.folio_multa,
    }));

    res.json({ success: true, impugnaciones: formateadas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
