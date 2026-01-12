const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// ============================================
// ENDPOINTS CIUDADANO - CORREGIDOS
// ============================================

// 1. GET /api/usuarios/:id/vehiculos - Obtener vehículos del usuario
router.get('/:id/vehiculos', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Primero obtener las placas del usuario
    const { data: userVehiculos, error: error1 } = await supabase
      .from('usuarios_vehiculos')
      .select('placa, alias, created_at')
      .eq('usuario_id', id);
    
    if (error1) throw error1;
    
    if (!userVehiculos || userVehiculos.length === 0) {
      return res.json({ success: true, vehiculos: [] });
    }
    
    // Obtener detalles de cada vehículo
    const placas = userVehiculos.map(v => v.placa);
    
    const { data: vehiculos, error: error2 } = await supabase
      .from('vehiculos')
      .select('*')
      .in('placa', placas);
    
    if (error2) throw error2;
    
    // Contar multas pendientes por placa
    const { data: multasCount } = await supabase
      .from('multas')
      .select('placa')
      .in('placa', placas)
      .eq('estatus', 'pendiente');
    
    // Combinar datos
    const resultado = userVehiculos.map(uv => {
      const vehiculo = vehiculos?.find(v => v.placa === uv.placa) || {};
      const multasPendientes = multasCount?.filter(m => m.placa === uv.placa).length || 0;
      
      return {
        placa: uv.placa,
        alias: uv.alias,
        marca: vehiculo.marca || null,
        modelo: vehiculo.modelo || null,
        color: vehiculo.color || null,
        tipo: vehiculo.tipo || null,
        anio: vehiculo.anio || null,
        multas_pendientes: multasPendientes,
        created_at: uv.created_at
      };
    });
    
    res.json({ success: true, vehiculos: resultado });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. POST /api/usuarios/:id/vehiculos - Agregar vehículo
router.post('/:id/vehiculos', async (req, res) => {
  try {
    const { id } = req.params;
    const { placa, alias } = req.body;
    
    if (!placa) {
      return res.status(400).json({ success: false, error: 'La placa es requerida' });
    }

    const placaUpper = placa.toUpperCase();
    
    // Verificar si ya está registrado para este usuario
    const { data: existe } = await supabase
      .from('usuarios_vehiculos')
      .select('placa')
      .eq('usuario_id', id)
      .eq('placa', placaUpper)
      .single();
    
    if (existe) {
      return res.status(400).json({ success: false, error: 'Este vehículo ya está registrado' });
    }

    // Verificar si el vehículo existe en la tabla vehiculos
    const { data: vehiculoExiste } = await supabase
      .from('vehiculos')
      .select('placa')
      .eq('placa', placaUpper)
      .single();

    // Si no existe, crear el vehículo
    if (!vehiculoExiste) {
      await supabase
        .from('vehiculos')
        .insert({ placa: placaUpper });
    }
    
    // Agregar relación usuario-vehículo
    const { data, error } = await supabase
      .from('usuarios_vehiculos')
      .insert({
        usuario_id: id,
        placa: placaUpper,
        alias: alias || null
      })
      .select()
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, vehiculo: data });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. DELETE /api/usuarios/:id/vehiculos/:placa - Eliminar vehículo
router.delete('/:id/vehiculos/:placa', async (req, res) => {
  try {
    const { id, placa } = req.params;
    
    const { error } = await supabase
      .from('usuarios_vehiculos')
      .delete()
      .eq('usuario_id', id)
      .eq('placa', placa.toUpperCase());
    
    if (error) throw error;
    
    res.json({ success: true, message: 'Vehículo eliminado' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. GET /api/usuarios/:id/multas - Multas del usuario (por sus vehículos)
router.get('/:id/multas', async (req, res) => {
  try {
    const { id } = req.params;
    
    // 1. Obtener placas del usuario
    const { data: userVehiculos } = await supabase
      .from('usuarios_vehiculos')
      .select('placa')
      .eq('usuario_id', id);
    
    if (!userVehiculos || userVehiculos.length === 0) {
      return res.json({ success: true, multas: [] });
    }
    
    const placas = userVehiculos.map(v => v.placa);
    
    // 2. Obtener vehiculo_ids de esas placas
    const { data: vehiculosData } = await supabase
      .from('vehiculos')
      .select('id, placa')
      .in('placa', placas);
    
    if (!vehiculosData || vehiculosData.length === 0) {
      return res.json({ success: true, multas: [] });
    }
    
    const vehiculoIds = vehiculosData.map(v => v.id);
    
    // 3. Obtener multas de esos vehiculo_ids
    const { data: multas, error } = await supabase
      .from('multas')
      .select('*')
      .in('vehiculo_id', vehiculoIds)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    
    // Agregar datos del vehículo a cada multa
    const multasFormateadas = (multas || []).map(m => {
      const vehiculo = vehiculosData.find(v => v.id === m.vehiculo_id) || {};
      return {
        ...m,
        placa: vehiculo.placa || null,
      };
    });
    
    res.json({ success: true, multas: multasFormateadas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. GET /api/usuarios/:id/pagos - Historial de pagos
router.get('/:id/pagos', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Obtener placas del usuario
    const { data: userVehiculos } = await supabase
      .from('usuarios_vehiculos')
      .select('placa')
      .eq('usuario_id', id);
    
    if (!userVehiculos || userVehiculos.length === 0) {
      return res.json({ success: true, pagos: [] });
    }
    
    const placas = userVehiculos.map(v => v.placa);
    
    // Obtener multas pagadas de esas placas
    const { data: multasPagadas, error } = await supabase
      .from('multas')
      .select('*')
      .in('placa', placas)
      .eq('estatus', 'pagada')
      .order('fecha_pago', { ascending: false });
    
    if (error) throw error;
    
    // Formatear como pagos
    const pagos = (multasPagadas || []).map(m => ({
      id: m.id,
      folio: m.folio,
      placa: m.placa,
      monto_original: m.monto,
      monto_pagado: m.monto_pagado || m.monto,
      descuento: m.descuento || 0,
      fecha_pago: m.fecha_pago,
      metodo_pago: m.metodo_pago || 'No especificado',
      linea_captura: m.linea_captura
    }));
    
    res.json({ success: true, pagos });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. GET /api/usuarios/:id/impugnaciones - Impugnaciones del usuario
router.get('/:id/impugnaciones', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Obtener placas del usuario
    const { data: userVehiculos } = await supabase
      .from('usuarios_vehiculos')
      .select('placa')
      .eq('usuario_id', id);
    
    if (!userVehiculos || userVehiculos.length === 0) {
      return res.json({ success: true, impugnaciones: [] });
    }
    
    const placas = userVehiculos.map(v => v.placa);
    
    // Obtener impugnaciones
    const { data: impugnaciones, error } = await supabase
      .from('impugnaciones')
      .select('*')
      .in('placa', placas)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    
    // Agregar info de la multa a cada impugnación
    const folios = [...new Set((impugnaciones || []).map(i => i.folio_multa).filter(Boolean))];
    
    let multasInfo = [];
    if (folios.length > 0) {
      const { data } = await supabase
        .from('multas')
        .select('folio, tipo_infraccion')
        .in('folio', folios);
      multasInfo = data || [];
    }
    
    const resultado = (impugnaciones || []).map(imp => {
      const multa = multasInfo.find(m => m.folio === imp.folio_multa);
      return {
        ...imp,
        tipo_infraccion: multa?.tipo_infraccion || imp.tipo_infraccion || 'No especificada'
      };
    });
    
    res.json({ success: true, impugnaciones: resultado });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
