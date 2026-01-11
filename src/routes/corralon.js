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
