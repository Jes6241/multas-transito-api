const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/corralones (catálogo)
router.get('/catalogo', async (req, res) => {
  try {
    const { data: corralones, error } = await supabase
      .from('corralones')
      .select('*')
      .eq('activo', true)
      .order('nombre');
    if (error) throw error;
    res.json({ success: true, corralones: corralones || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/corralon/buscar-placa/:placa
router.get('/buscar-placa/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    
    console.log('🔍 Buscando vehículo en corralón por placa:', placa);

    // Buscar vehículos en corralón que NO estén liberados
    const { data: registros, error } = await supabase
      .from('corralon')
      .select(`
        *,
        corralones(id, nombre, direccion, capacidad),
        multas:multa_id(
          id, folio, monto, monto_final, estatus, linea_captura,
          vehiculos:vehiculo_id(id, placa, marca, modelo, color,anio)
        )
      `)
      .neq('estatus', 'liberado')
      .order('fecha_ingreso', { ascending: false });

    if (error) throw error;

    // Filtrar por placa del vehículo asociado a la multa
    const vehiculoEncontrado = registros?.find(r => 
      r.multas?.vehiculos?.placa?.toUpperCase() === placa.toUpperCase()
    );

    if (vehiculoEncontrado) {
      // Calcular días de estancia
      const fechaIngreso = new Date(vehiculoEncontrado.fecha_ingreso);
      const hoy = new Date();
      const diasEstancia = Math.max(1, Math.ceil((hoy - fechaIngreso) / (1000 * 60 * 60 * 24)));

      // Tarifas (puedes moverlas a una tabla de configuración)
      const COSTO_GRUA = 1500;
      const COSTO_PENSION_DIARIA = 180;

      console.log('✅ Vehículo encontrado:', vehiculoEncontrado.folio_remision);
      console.log(`   Placa: ${placa}`);
      console.log(`   Días en corralón: ${diasEstancia}`);

      res.json({
        success: true,
        vehiculo: {
          ...vehiculoEncontrado,
          multa: vehiculoEncontrado.multas,
          costo_grua: COSTO_GRUA,
          costo_pension: COSTO_PENSION_DIARIA,
          dias_estancia: diasEstancia,
        }
      });
    } else {
      console.log('ℹ️ No se encontró vehículo con placa:', placa);
      res.json({
        success: false,
        message: 'Vehículo no encontrado en corralón'
      });
    }
  } catch (error) {
    console.error('❌ Error buscando por placa:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/corralon/buscar-por-multa/:multaId
router.get('/buscar-por-multa/:multaId', async (req, res) => {
  try {
    const { multaId } = req.params;
    
    console.log('🔍 Buscando en corralón por multa_id:', multaId);

    // Buscar registro en corralón que coincida exactamente con esta multa
    const { data: registro, error } = await supabase
      .from('corralon')
      .select(`
        *,
        corralones(id, nombre, direccion, capacidad),
        multas:multa_id(
          id, folio, monto, monto_final, estatus, linea_captura,
          vehiculos:vehiculo_id(id, placa, marca, modelo, color, anio)
        )
      `)
      .eq('multa_id', multaId)
      .neq('estatus', 'liberado')
      .single();

    if (error && error.code !== 'PGRST116') throw error;

    if (registro) {
      // Calcular días de estancia
      const fechaIngreso = new Date(registro.fecha_ingreso);
      const hoy = new Date();
      const diasEstancia = Math.max(1, Math.ceil((hoy - fechaIngreso) / (1000 * 60 * 60 * 24)));

      const COSTO_GRUA = 1500;
      const COSTO_PENSION_DIARIA = 180;

      console.log('✅ Multa tiene vehículo en corralón:', registro.folio_remision);

      res.json({
        success: true,
        vehiculo: {
          ...registro,
          multa: registro.multas,
          costo_grua: COSTO_GRUA,
          costo_pension: COSTO_PENSION_DIARIA,
          dias_estancia: diasEstancia,
        }
      });
    } else {
      console.log('ℹ️ Esta multa no tiene vehículo en corralón');
      res.json({
        success: false,
        message: 'Esta multa no tiene vehículo en corralón'
      });
    }
  } catch (error) {
    console.error('❌ Error buscando por multa_id:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/corralon
router.get('/', async (req, res) => {
  try {
    const { data: vehiculos, error } = await supabase
      .from('corralon')
      .select('*, corralones(nombre, direccion)')
      .order('fecha_ingreso', { ascending: false });
    if (error) throw error;
    res.json({ success: true, total: vehiculos?.length || 0, vehiculos: vehiculos || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH /api/corralon/:id/pago-completado
router.patch('/:id/pago-completado', async (req, res) => {
  try {
    const { id } = req.params;
    const { referencia_pago, monto_pagado, incluye_multa, incluye_grua, incluye_pension, dias_pension } = req.body;

    console.log('\n💳 ========================================');
    console.log('💳 Pago de corralón completado');
    console.log(`💳 ID: ${id}`);
    console.log(`💳 Referencia: ${referencia_pago}`);
    console.log(`💳 Monto: $${monto_pagado}`);
    console.log('💳 ========================================');

    const { data: registro, error: errorGet } = await supabase
      .from('corralon')
      .select('*')
      .eq('id', id)
      .single();

    if (errorGet || !registro) {
      return res.status(404).json({ success: false, error: 'Registro no encontrado' });
    }

    // Actualizar estado a listo_liberar
    const { error: errorUpdate } = await supabase
      .from('corralon')
      .update({
        estatus: 'listo_liberar',
        pago_referencia: referencia_pago,
        pago_monto: monto_pagado,
        pago_fecha: new Date().toISOString(),
        pago_incluye_multa: incluye_multa,
        pago_incluye_grua: incluye_grua,
        pago_incluye_pension: incluye_pension,
        pago_dias_pension: dias_pension,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (errorUpdate) throw errorUpdate;

    console.log('✅ Vehículo listo para liberar');
    console.log(`   Folio: ${registro.folio_remision}`);

    res.json({
      success: true,
      message: 'Pago registrado. Vehículo listo para liberar.',
      folio_remision: registro.folio_remision,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH /api/corralon/:id/liberar
router.patch('/:id/liberar', async (req, res) => {
  try {
    const { id } = req.params;
    const { fotos_liberacion } = req.body;

    console.log('\n🔓 ========================================');
    console.log('🔓 Liberando vehículo');
    console.log(`🔓 ID: ${id}`);
    console.log(`📷 Fotos de liberación: ${fotos_liberacion?.length || 0}`);
    console.log('🔓 ========================================');

    const { data: registro, error: errorGet } = await supabase
      .from('corralon')
      .select('*, corralones(*)')
      .eq('id', id)
      .single();

    if (errorGet || !registro) {
      return res.status(404).json({ success: false, error: 'Registro no encontrado' });
    }

    if (registro.estatus === 'liberado') {
      return res.json({ success: false, error: 'Este vehículo ya fue liberado' });
    }

    let totalFotosGuardadas = 0;

    if (fotos_liberacion && fotos_liberacion.length > 0) {
      console.log(`📷 Guardando ${fotos_liberacion.length} fotos de liberación...`);

      for (let i = 0; i < fotos_liberacion.length; i++) {
        try {
          let base64Data = fotos_liberacion[i];
          if (base64Data.includes(',')) {
            base64Data = base64Data.split(',')[1];
          }
          base64Data = base64Data.replace(/\s/g, '');

          const buffer = Buffer.from(base64Data, 'base64');

          if (buffer.length < 1000) continue;

          const fileName = `liberacion/${registro.folio_remision}/foto_${i + 1}_${Date.now()}.jpg`;

          const { error: uploadError } = await supabase.storage
            .from('corralon')
            .upload(fileName, buffer, {
              contentType: 'image/jpeg',
              cacheControl: '3600',
              upsert: true,
            });

          if (!uploadError) {
            const { data: urlData } = supabase.storage
              .from('corralon')
              .getPublicUrl(fileName);

            await supabase.from('fotos_corralon').insert({
              corralon_registro_id: id,
              tipo: 'liberacion',
              url: urlData.publicUrl,
              descripcion: `Foto de liberación ${i + 1}`,
            });

            totalFotosGuardadas++;
            console.log(`✅ Foto liberación ${i + 1} guardada`);
          } else {
            console.error(`❌ Error subiendo foto ${i + 1}:`, uploadError);
          }
        } catch (e) {
          console.error(`❌ Error procesando foto liberación ${i + 1}:`, e);
        }
      }
    }

    const { error: errorUpdate } = await supabase
      .from('corralon')
      .update({
        estatus: 'liberado',
        fecha_liberacion: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (errorUpdate) {
      throw errorUpdate;
    }

    console.log('✅ Vehículo liberado');
    console.log(`   Folio: ${registro.folio_remision}`);

    if (registro.corralon_id) {
      const { data: corralon } = await supabase
        .from('corralones')
        .select('vehiculos_actuales')
        .eq('id', registro.corralon_id)
        .single();

      if (corralon && corralon.vehiculos_actuales > 0) {
        await supabase
          .from('corralones')
          .update({
            vehiculos_actuales: corralon.vehiculos_actuales - 1,
          })
          .eq('id', registro.corralon_id);

        console.log(`📊 Corralón actualizado: ${corralon.vehiculos_actuales} - 1 vehículos`);
      }
    }

    console.log('\n🎉 ========================================');
    console.log('🎉 Vehículo liberado exitosamente');
    console.log(`🎉 Fotos guardadas: ${totalFotosGuardadas}`);
    console.log('🎉 ========================================\n');

    res.json({
      success: true,
      message: 'Vehículo liberado exitosamente',
      folio: registro.folio_remision,
      fotos_guardadas: totalFotosGuardadas,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/corralon/:id/fotos
router.get('/:id/fotos', async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo } = req.query;

    let query = supabase
      .from('fotos_corralon')
      .select('*')
      .eq('corralon_registro_id', id)
      .order('created_at', { ascending: true });

    if (tipo) {
      query = query.eq('tipo', tipo);
    }

    const { data: fotos, error } = await query;

    if (error) throw error;

    res.json({
      success: true,
      total: fotos?.length || 0,
      fotos: fotos || [],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
