const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/multas
router.get('/', async (req, res) => {
  try {
    const { data: multas, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/multas/folio/:folio
router.get('/folio/:folio', async (req, res) => {
  try {
    const { folio } = req.params;
    const { data: multa, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('folio', folio)
      .single();

    if (error || !multa) {
      return res.status(404).json({ success: false, message: 'Multa no encontrada' });
    }
    res.json({ success: true, multa });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/multas/:id
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { data: multa, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('id', id)
      .single();

    if (error || !multa) {
      return res.status(404).json({ success: false, message: 'Multa no encontrada' });
    }
    res.json({ success: true, multa });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/multas/placa/:placa
router.get('/placa/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({ success: true, multas: [] });
    }

    const { data: multas, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/multas
router.post('/', async (req, res) => {
  try {
    const {
      placa,
      tipo_infraccion,
      descripcion,
      fundamento_legal,
      monto,
      monto_final,
      descuento,
      direccion,
      latitud,
      longitud,
      agente_id,
      fotos,
      firma_agente,
      firma_infractor,
      // ✅ Campos de línea de captura de Tesorería
      linea_captura,
      fecha_vencimiento,
      linea_captura_id,
    } = req.body;

    // ✅ Debug para verificar datos recibidos
    console.log('📦 Datos recibidos:', JSON.stringify({
      linea_captura,
      fecha_vencimiento,
      linea_captura_id,
    }, null, 2));

    console.log('\n📝 ========================================');
    console.log('📝 Creando nueva multa');
    console.log(`📝 Placa: ${placa}`);
    console.log(`📝 Fundamento: ${fundamento_legal || 'N/A'}`);
    console.log(`📷 Fotos: ${fotos?.length || 0}`);
    console.log(`✍️ Firma agente: ${firma_agente ? 'Sí' : 'No'}`);
    console.log(`✍️ Firma infractor: ${firma_infractor ? 'Sí' : 'No'}`);
    console.log(`🏦 Línea de captura: ${linea_captura || 'Se generará local'}`);
    console.log('📝 ========================================');

    const folio = req.body.folio || `MUL-${Date.now().toString(36).toUpperCase()}`;

    let vehiculo_id = null;
    let { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      const { data: nuevoVehiculo } = await supabase
        .from('vehiculos')
        .insert({ placa: placa.toUpperCase() })
        .select()
        .single();
      if (nuevoVehiculo) vehiculo_id = nuevoVehiculo.id;
    } else {
      vehiculo_id = vehiculo.id;
    }

    const { data: multa, error: errorMulta } = await supabase
      .from('multas')
      .insert({
        folio,
        vehiculo_id,
        agente_id: agente_id || null,
        tipo_infraccion,
        descripcion: descripcion || tipo_infraccion,
        fundamento_legal: fundamento_legal || null,
        monto: monto || 0,
        descuento: descuento || 0,
        monto_final: monto_final || monto || 0,
        direccion,
        latitud: latitud || null,
        longitud: longitud || null,
        estatus: 'pendiente',
        // ✅ Usar línea de Tesorería si viene, sino generar local
        linea_captura: linea_captura || `LC${Date.now().toString().slice(-12)}`,
        fecha_vencimiento: fecha_vencimiento || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        firma_agente: firma_agente || null,
        firma_infractor: firma_infractor || null,
        fecha_firma: firma_agente ? new Date().toISOString() : null,
      })
      .select()
      .single();

    if (errorMulta) throw errorMulta;

    console.log(`✅ Multa creada: ${folio}`);
    console.log(`🏦 Línea de captura guardada: ${multa.linea_captura}`);

    const evidenciasCreadas = [];
    if (fotos && fotos.length > 0) {
      console.log(`📷 Subiendo ${fotos.length} fotos...`);
      for (let i = 0; i < fotos.length; i++) {
        try {
          let base64Data = fotos[i];
          if (base64Data.includes(',')) base64Data = base64Data.split(',')[1];
          base64Data = base64Data.replace(/\s/g, '');
          const buffer = Buffer.from(base64Data, 'base64');
          if (buffer.length < 1000) continue;

          const fileName = `multas/${folio}/evidencia_${i + 1}_${Date.now()}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from('evidencias')
            .upload(fileName, buffer, { contentType: 'image/jpeg', cacheControl: '3600', upsert: true });

          if (!uploadError) {
            const { data: urlData } = supabase.storage.from('evidencias').getPublicUrl(fileName);
            const { data: evidencia } = await supabase
              .from('evidencias')
              .insert({ multa_id: multa.id, tipo: 'foto', url: urlData.publicUrl, descripcion: `Evidencia ${i + 1}`, tamanio: buffer.length })
              .select()
              .single();
            if (evidencia) {
              evidenciasCreadas.push(evidencia);
              console.log(`✅ Foto ${i + 1} subida`);
            }
          }
        } catch (e) {
          console.error(`❌ Error foto ${i + 1}:`, e.message);
        }
      }
    }

    console.log('\n🎉 ========================================');
    console.log(`🎉 Multa ${folio} creada exitosamente`);
    console.log(`🎉 Evidencias: ${evidenciasCreadas.length}`);
    console.log(`🎉 Firmada: ${firma_agente ? 'Sí' : 'No'}`);
    console.log(`🎉 Línea captura: ${multa.linea_captura}`);
    console.log('🎉 ========================================\n');

    res.json({
      success: true,
      multa: { ...multa, evidencias: evidenciasCreadas },
      mensaje: `Multa ${folio} creada`,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH /api/multas/:id/firmas
router.patch('/:id/firmas', async (req, res) => {
  try {
    const { id } = req.params;
    const { firma_agente, firma_infractor } = req.body;

    console.log('\n✍️ ========================================');
    console.log(`✍️ Guardando firmas para multa: ${id}`);
    console.log(`✍️ Firma agente: ${firma_agente ? 'Sí' : 'No'}`);
    console.log(`✍️ Firma infractor: ${firma_infractor ? 'Sí' : 'No'}`);
    console.log('✍️ ========================================');

    const { data, error } = await supabase
      .from('multas')
      .update({
        firma_agente,
        firma_infractor,
        fecha_firma: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ Error guardando firmas:', error);
      throw error;
    }

    console.log('✅ Firmas guardadas correctamente\n');

    res.json({
      success: true,
      message: 'Firmas guardadas correctamente',
      multa: data,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/multas/:id - Actualizar una multa
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { estatus, fecha_pago, metodo_pago, monto_pagado, linea_captura, vigencia_linea_captura, linea_captura_id, monto_final } = req.body;
    
    // Construir objeto de actualización solo con campos proporcionados
    const actualizacion = {};
    if (estatus !== undefined) actualizacion.estatus = estatus;
    if (fecha_pago !== undefined) actualizacion.fecha_pago = fecha_pago;
    if (metodo_pago !== undefined) actualizacion.metodo_pago = metodo_pago;
    if (monto_pagado !== undefined) actualizacion.monto_pagado = monto_pagado;
    if (linea_captura !== undefined) actualizacion.linea_captura = linea_captura;
    if (vigencia_linea_captura !== undefined) actualizacion.vigencia_linea_captura = vigencia_linea_captura;
    if (linea_captura_id !== undefined) actualizacion.linea_captura_id = linea_captura_id;
    if (monto_final !== undefined) actualizacion.monto_final = monto_final;
    
    const { data, error } = await supabase
      .from('multas')
      .update(actualizacion)
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, multa: data });
  } catch (error) {
    console.error('Error actualizando multa:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
