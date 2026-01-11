const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/solicitudes-grua
router.get('/', async (req, res) => {
  try {
    const { data: solicitudes, error } = await supabase
      .from('solicitudes_grua')
      .select('*, gruas(id, numero, placa, operador_nombre, operador_telefono)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ success: true, total: solicitudes?.length || 0, solicitudes: solicitudes || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/solicitudes-grua/hoy
router.get('/hoy', async (req, res) => {
  try {
    const hoy = new Date().toISOString().split('T')[0];
    const { data: solicitudes, error } = await supabase
      .from('solicitudes_grua')
      .select('*, gruas(id, numero, placa, operador_nombre, operador_telefono)')
      .gte('created_at', `${hoy}T00:00:00`)
      .lte('created_at', `${hoy}T23:59:59`)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ success: true, total: solicitudes?.length || 0, solicitudes: solicitudes || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/solicitudes-grua
router.post('/', async (req, res) => {
  try {
    const { agente_id, grua_id, multa_id, ubicacion, latitud, longitud, notas, vehiculos } = req.body;

    console.log('\n🚛 Nueva solicitud de grúa');

    const { data: solicitud, error } = await supabase
      .from('solicitudes_grua')
      .insert({
        agente_id: agente_id || null,
        grua_id,
        multa_id: multa_id || null,
        ubicacion,
        latitud,
        longitud,
        notas: vehiculos ? JSON.stringify(vehiculos) : notas,
        estatus: 'pendiente',
      })
      .select('*, gruas(id, numero, placa, operador_nombre, operador_telefono)')
      .single();

    if (error) throw error;

    await supabase.from('gruas').update({ disponible: false }).eq('id', grua_id);

    console.log(`✅ Grúa ${solicitud.gruas?.numero} asignada`);
    console.log(`📍 Ubicación: ${ubicacion}`);

    res.json({
      success: true,
      solicitud,
      mensaje: 'Grúa solicitada exitosamente',
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH /api/solicitudes-grua/:id/cancelar
router.patch('/:id/cancelar', async (req, res) => {
  try {
    const { id } = req.params;

    const { data: solicitud } = await supabase
      .from('solicitudes_grua')
      .select('*')
      .eq('id', id)
      .single();

    if (!solicitud) {
      return res.status(404).json({ success: false, message: 'Solicitud no encontrada' });
    }

    await supabase
      .from('solicitudes_grua')
      .update({ estatus: 'cancelada', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (solicitud.grua_id) {
      await supabase.from('gruas').update({ disponible: true }).eq('id', solicitud.grua_id);
    }

    res.json({ success: true, message: 'Solicitud cancelada y grúa liberada' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/solicitudes-grua/:id/recibir
router.post('/:id/recibir', async (req, res) => {
  try {
    const { id } = req.params;
    const { corralon_id, personal_id, fotos_ingreso } = req.body;

    console.log('\n📥 ========================================');
    console.log('📥 Recibiendo vehículo en corralón');
    console.log(`📥 Solicitud: ${id}`);
    console.log(`📷 Fotos recibidas: ${fotos_ingreso?.length || 0}`);
    console.log('📥 ========================================');

    const { data: solicitud, error: errorSol } = await supabase
      .from('solicitudes_grua')
      .select('*, gruas(*)')
      .eq('id', id)
      .single();

    if (errorSol || !solicitud) {
      return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });
    }

    if (solicitud.estatus === 'completada') {
      return res.json({ success: false, error: 'Esta solicitud ya fue procesada' });
    }

    if (solicitud.estatus === 'cancelada') {
      return res.json({ success: false, error: 'Esta solicitud fue cancelada' });
    }

    const { data: corralon } = await supabase
      .from('corralones')
      .select('*')
      .eq('id', corralon_id)
      .single();

    if (!corralon) {
      return res.status(404).json({ success: false, error: 'Corralón no encontrado' });
    }

    console.log(`📍 Corralón: ${corralon.nombre}`);

    let vehiculos = [];
    try {
      vehiculos = JSON.parse(solicitud.notas || '[]');
    } catch {
      vehiculos = [];
    }

    console.log(`🚗 Vehículos a registrar: ${vehiculos.length}`);

    const folios = [];
    const registros = [];
    let totalFotosGuardadas = 0;

    for (const vehiculo of vehiculos) {
      const folioRemision = `REM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
      const tarjetonResguardo = `TRG-${Math.random().toString(36).substr(2, 8).toUpperCase()}`;

      const nuevoRegistro = {
        multa_id: vehiculo.multa_id || solicitud.multa_id || null,
        folio_remision: folioRemision,
        tarjeton_resguardo: tarjetonResguardo,
        ubicacion: solicitud.ubicacion || 'Sin ubicación',
        direccion_corralon: corralon.direccion,
        latitud: solicitud.latitud || null,
        longitud: solicitud.longitud || null,
        fecha_ingreso: new Date().toISOString(),
        fecha_liberacion: null,
        estatus: 'ingresado',
        grua_id: solicitud.grua_id || null,
        personal_id: personal_id || solicitud.agente_id || null,
        corralon_id: corralon_id,
        solicitud_grua_id: solicitud.id,
      };

      const { data, error: errorInsert } = await supabase
        .from('corralon')
        .insert(nuevoRegistro)
        .select()
        .single();

      if (errorInsert) {
        console.error(`❌ Error insertando vehículo ${vehiculo.placa}:`, errorInsert);
      } else {
        console.log(`✅ Vehículo ${vehiculo.placa} registrado`);
        console.log(`   Folio: ${folioRemision}`);
        console.log(`   Tarjetón: ${tarjetonResguardo}`);
        folios.push(folioRemision);
        registros.push(data);

        if (fotos_ingreso && fotos_ingreso.length > 0) {
          console.log(`📷 Guardando ${fotos_ingreso.length} fotos para ${vehiculo.placa}...`);

          for (let i = 0; i < fotos_ingreso.length; i++) {
            try {
              let base64Data = fotos_ingreso[i];
              if (base64Data.includes(',')) {
                base64Data = base64Data.split(',')[1];
              }
              base64Data = base64Data.replace(/\s/g, '');

              const buffer = Buffer.from(base64Data, 'base64');

              if (buffer.length < 1000) {
                console.log(`⚠️ Foto ${i + 1} muy pequeña, saltando...`);
                continue;
              }

              const fileName = `ingreso/${folioRemision}/foto_${i + 1}_${Date.now()}.jpg`;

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
                  corralon_registro_id: data.id,
                  tipo: 'ingreso',
                  url: urlData.publicUrl,
                  descripcion: `Foto de ingreso ${i + 1}`,
                });

                totalFotosGuardadas++;
                console.log(`✅ Foto ${i + 1} guardada`);
              } else {
                console.error(`❌ Error subiendo foto ${i + 1}:`, uploadError);
              }
            } catch (e) {
              console.error(`❌ Error procesando foto ${i + 1}:`, e);
            }
          }
        }
      }
    }

    await supabase
      .from('corralones')
      .update({
        vehiculos_actuales: (corralon.vehiculos_actuales || 0) + vehiculos.length,
      })
      .eq('id', corralon_id);

    console.log(`📊 Corralón actualizado: ${corralon.vehiculos_actuales || 0} + ${vehiculos.length} vehículos`);

    await supabase
      .from('solicitudes_grua')
      .update({
        estatus: 'completada',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    console.log('✅ Solicitud marcada como completada');

    if (solicitud.grua_id) {
      await supabase
        .from('gruas')
        .update({ disponible: true })
        .eq('id', solicitud.grua_id);

      console.log(`✅ Grúa ${solicitud.gruas?.numero} liberada y disponible`);
    }

    console.log('\n🎉 ========================================');
    console.log('🎉 Proceso completado exitosamente');
    console.log(`🎉 Registros: ${registros.length}`);
    console.log(`🎉 Fotos guardadas: ${totalFotosGuardadas}`);
    console.log('🎉 ========================================\n');

    res.json({
      success: true,
      message: 'Vehículos registrados en corralón',
      registros: registros.length,
      folios,
      fotos_guardadas: totalFotosGuardadas,
      corralon: corralon.nombre,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
