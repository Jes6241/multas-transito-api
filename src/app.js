const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const supabase = createClient(
  process.env. SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// =============================================
// AUTENTICACIÓN
// =============================================

app. post('/api/auth/login', async (req, res) => {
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
    res.status(500).json({ success: false, error: error. message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { nombre, email, password } = req.body;
    const { data: existente } = await supabase
      .from('usuarios')
      .select('id')
      .eq('email', email)
      .single();

    if (existente) {
      return res.status(400).json({ success: false, message:  'El email ya está registrado' });
    }

    const { data: usuario, error } = await supabase
      .from('usuarios')
      .insert({ nombre, email, password, rol: 'ciudadano', activo: true })
      .select()
      .single();

    if (error) throw error;
    res.json({ success: true, user: usuario });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// MULTAS
// =============================================

app.get('/api/multas', async (req, res) => {
  try {
    const { data: multas, error } = await supabase
      . from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/folio/:folio', async (req, res) => {
  try {
    const { folio } = req.params;
    const { data: multa, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('folio', folio)
      .single();

    if (error || !multa) {
      return res. status(404).json({ success: false, message: 'Multa no encontrada' });
    }
    res.json({ success: true, multa });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { data: multa, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('id', id)
      .single();

    if (error || ! multa) {
      return res.status(404).json({ success: false, message: 'Multa no encontrada' });
    }
    res.json({ success: true, multa });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/placa/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa. toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({ success: true, multas: [] });
    }

    const { data:  multas, error } = await supabase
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

// =============================================
// CREAR MULTA (CON FIRMAS)
// =============================================

app. post('/api/multas', async (req, res) => {
  try {
    const {
      placa,
      tipo_infraccion,
      descripcion,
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
    } = req.body;

    console.log('\n📝 ========================================');
    console.log('📝 Creando nueva multa');
    console.log(`📝 Placa:  ${placa}`);
    console.log(`📷 Fotos: ${fotos?. length || 0}`);
    console.log(`✍️ Firma agente: ${firma_agente ?  'Sí' : 'No'}`);
    console.log(`✍️ Firma infractor: ${firma_infractor ? 'Sí' : 'No'}`);
    console.log('📝 ========================================');

    const folio = req.body.folio || `MUL-${Date. now().toString(36).toUpperCase()}`;

    let vehiculo_id = null;
    let { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      const { data: nuevoVehiculo } = await supabase
        .from('vehiculos')
        .insert({ placa:  placa.toUpperCase() })
        .select()
        .single();
      if (nuevoVehiculo) vehiculo_id = nuevoVehiculo.id;
    } else {
      vehiculo_id = vehiculo.id;
    }

    const { data: multa, error:  errorMulta } = await supabase
      . from('multas')
      .insert({
        folio,
        vehiculo_id,
        agente_id:  agente_id || null,
        tipo_infraccion,
        descripcion:  descripcion || tipo_infraccion,
        monto:  monto || 0,
        descuento:  descuento || 0,
        monto_final: monto_final || monto || 0,
        direccion,
        latitud:  latitud || null,
        longitud:  longitud || null,
        estatus: 'pendiente',
        linea_captura: `LC${Date.now().toString().slice(-12)}`,
        fecha_vencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        firma_agente:  firma_agente || null,
        firma_infractor: firma_infractor || null,
        fecha_firma: firma_agente ? new Date().toISOString() : null,
      })
      .select()
      .single();

    if (errorMulta) throw errorMulta;

    console.log(`✅ Multa creada:  ${folio}`);

    const evidenciasCreadas = [];
    if (fotos && fotos.length > 0) {
      console.log(`📷 Subiendo ${fotos.length} fotos...`);
      for (let i = 0; i < fotos. length; i++) {
        try {
          let base64Data = fotos[i];
          if (base64Data.includes(',')) base64Data = base64Data.split(',')[1];
          base64Data = base64Data.replace(/\s/g, '');
          const buffer = Buffer.from(base64Data, 'base64');
          if (buffer.length < 1000) continue;

          const fileName = `multas/${folio}/evidencia_${i + 1}_${Date.now()}.jpg`;
          const { error:  uploadError } = await supabase.storage
            .from('evidencias')
            .upload(fileName, buffer, { contentType: 'image/jpeg', cacheControl: '3600', upsert: true });

          if (!uploadError) {
            const { data: urlData } = supabase.storage.from('evidencias').getPublicUrl(fileName);
            const { data: evidencia } = await supabase
              .from('evidencias')
              .insert({ multa_id: multa.id, tipo: 'foto', url:  urlData. publicUrl, descripcion:  `Evidencia ${i + 1}`, tamanio: buffer.length })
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
    console.log(`🎉 Evidencias:  ${evidenciasCreadas.length}`);
    console.log(`🎉 Firmada:  ${firma_agente ? 'Sí' : 'No'}`);
    console.log('🎉 ========================================\n');

    res.json({
      success:  true,
      multa:  { ... multa, evidencias: evidenciasCreadas },
      mensaje: `Multa ${folio} creada`,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// PARQUÍMETROS
// =============================================

app.get('/api/parquimetros/:placa', async (req, res) => {
  try {
    const { placa } = req.params;

    console.log(`\n🅿️ Verificando parquímetro para:  ${placa. toUpperCase()}`);

    const { data:  registro, error } = await supabase
      .from('parquimetros')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error || !registro) {
      return res. json({
        success: true,
        encontrado: false,
        mensaje: 'No se encontró registro de pago para esta placa',
        placa: placa. toUpperCase(),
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
      return `${hrs. toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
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
      tiempo_restante_min: expirado ?  0 : tiempoRestanteMin,
      tiempo_expirado:  expirado ?  formatearTiempo(tiempoExpiradoMin) : null,
      tiempo_expirado_min: tiempoExpiradoMin,
      estatus: expirado ? 'expirado' :  'activo',
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

app.post('/api/parquimetros', async (req, res) => {
  try {
    const { placa, zona, ubicacion, tiempo_minutos, monto } = req.body;

    const horaInicio = new Date();
    const horaFin = new Date(horaInicio.getTime() + (tiempo_minutos * 60000));

    const { data, error } = await supabase
      . from('parquimetros')
      .insert({
        placa:  placa.toUpperCase(),
        zona:  zona || 'Centro',
        ubicacion: ubicacion || '',
        tiempo_pagado: tiempo_minutos,
        monto:  monto || (tiempo_minutos / 60) * 10,
        hora_inicio: horaInicio.toISOString(),
        hora_fin: horaFin.toISOString(),
        estatus: 'activo',
      })
      .select()
      .single();

    if (error) throw error;

    res.json({
      success:  true,
      mensaje: 'Pago registrado',
      registro: data,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// GUARDAR/ACTUALIZAR FIRMAS DE MULTA
// =============================================

app.patch('/api/multas/:id/firmas', async (req, res) => {
  try {
    const { id } = req.params;
    const { firma_agente, firma_infractor } = req.body;

    console.log('\n✍️ ========================================');
    console.log(`✍️ Guardando firmas para multa: ${id}`);
    console.log(`✍️ Firma agente: ${firma_agente ? 'Sí' : 'No'}`);
    console.log(`✍️ Firma infractor: ${firma_infractor ? 'Sí' :  'No'}`);
    console.log('✍️ ========================================');

    const { data, error } = await supabase
      . from('multas')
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

// =============================================
// GRÚAS
// =============================================

app.get('/api/gruas', async (req, res) => {
  try {
    const { data: gruas, error } = await supabase. from('gruas').select('*').order('numero');
    if (error) throw error;
    res.json({ success: true, total: gruas?. length || 0, gruas:  gruas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/gruas/disponibles', async (req, res) => {
  try {
    const { data: gruas, error } = await supabase
      .from('gruas')
      .select('*')
      .eq('disponible', true)
      .order('numero');
    if (error) throw error;
    res.json({ success: true, total: gruas?.length || 0, gruas:  gruas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// CORRALONES (Catálogo)
// =============================================

app.get('/api/corralones', async (req, res) => {
  try {
    const { data: corralones, error } = await supabase
      .from('corralones')
      .select('*')
      .eq('activo', true)
      .order('nombre');
    if (error) throw error;
    res.json({ success: true, corralones: corralones || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// SOLICITUDES DE GRÚA
// =============================================

app.get('/api/solicitudes-grua', async (req, res) => {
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

app.get('/api/solicitudes-grua/hoy', async (req, res) => {
  try {
    const hoy = new Date().toISOString().split('T')[0];
    const { data: solicitudes, error } = await supabase
      . from('solicitudes_grua')
      .select('*, gruas(id, numero, placa, operador_nombre, operador_telefono)')
      . gte('created_at', `${hoy}T00:00:00`)
      .lte('created_at', `${hoy}T23:59:59`)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ success: true, total:  solicitudes?.length || 0, solicitudes: solicitudes || [] });
  } catch (error) {
    res.status(500).json({ success: false, error:  error.message });
  }
});

app.post('/api/solicitudes-grua', async (req, res) => {
  try {
    const { agente_id, grua_id, multa_id, ubicacion, latitud, longitud, notas, vehiculos } = req.body;

    console.log('\n🚛 Nueva solicitud de grúa');

    const { data:  solicitud, error } = await supabase
      .from('solicitudes_grua')
      .insert({
        agente_id:  agente_id || null,
        grua_id,
        multa_id:  multa_id || null,
        ubicacion,
        latitud,
        longitud,
        notas:  vehiculos ?  JSON.stringify(vehiculos) : notas,
        estatus: 'pendiente',
      })
      .select('*, gruas(id, numero, placa, operador_nombre, operador_telefono)')
      .single();

    if (error) throw error;

    await supabase.from('gruas').update({ disponible: false }).eq('id', grua_id);

    console.log(`✅ Grúa ${solicitud.gruas?. numero} asignada`);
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

app.patch('/api/solicitudes-grua/:id/cancelar', async (req, res) => {
  try {
    const { id } = req.params;

    const { data:  solicitud } = await supabase
      .from('solicitudes_grua')
      .select('*')
      .eq('id', id)
      .single();

    if (!solicitud) {
      return res. status(404).json({ success: false, message: 'Solicitud no encontrada' });
    }

    await supabase
      .from('solicitudes_grua')
      .update({ estatus: 'cancelada', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (solicitud.grua_id) {
      await supabase.from('gruas').update({ disponible: true }).eq('id', solicitud. grua_id);
    }

    res.json({ success: true, message: 'Solicitud cancelada y grúa liberada' });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// RECIBIR VEHÍCULO EN CORRALÓN (CON FOTOS)
// =============================================

app. post('/api/solicitudes-grua/:id/recibir', async (req, res) => {
  try {
    const { id } = req.params;
    const { corralon_id, personal_id, fotos_ingreso } = req.body;

    console.log('\n📥 ========================================');
    console.log('📥 Recibiendo vehículo en corralón');
    console.log(`📥 Solicitud:  ${id}`);
    console.log(`📷 Fotos recibidas: ${fotos_ingreso?. length || 0}`);
    console.log('📥 ========================================');

    const { data:  solicitud, error:  errorSol } = await supabase
      .from('solicitudes_grua')
      .select('*, gruas(*)')
      .eq('id', id)
      .single();

    if (errorSol || !solicitud) {
      return res. status(404).json({ success: false, error: 'Solicitud no encontrada' });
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
      return res.status(404).json({ success: false, error:  'Corralón no encontrado' });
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
        longitud: solicitud. longitud || null,
        fecha_ingreso: new Date().toISOString(),
        fecha_liberacion: null,
        estatus: 'ingresado',
        grua_id: solicitud.grua_id || null,
        personal_id: personal_id || solicitud.agente_id || null,
        corralon_id:  corralon_id,
        solicitud_grua_id: solicitud.id,
      };

      const { data, error:  errorInsert } = await supabase
        . from('corralon')
        .insert(nuevoRegistro)
        .select()
        .single();

      if (errorInsert) {
        console.error(`❌ Error insertando vehículo ${vehiculo.placa}:`, errorInsert);
      } else {
        console.log(`✅ Vehículo ${vehiculo. placa} registrado`);
        console.log(`   Folio: ${folioRemision}`);
        console.log(`   Tarjetón: ${tarjetonResguardo}`);
        folios.push(folioRemision);
        registros.push(data);

        if (fotos_ingreso && fotos_ingreso.length > 0) {
          console.log(`📷 Guardando ${fotos_ingreso.length} fotos para ${vehiculo.placa}...`);

          for (let i = 0; i < fotos_ingreso. length; i++) {
            try {
              let base64Data = fotos_ingreso[i];
              if (base64Data. includes(',')) {
                base64Data = base64Data. split(',')[1];
              }
              base64Data = base64Data.replace(/\s/g, '');

              const buffer = Buffer.from(base64Data, 'base64');

              if (buffer. length < 1000) {
                console.log(`⚠️ Foto ${i + 1} muy pequeña, saltando...`);
                continue;
              }

              const fileName = `ingreso/${folioRemision}/foto_${i + 1}_${Date. now()}.jpg`;

              const { error: uploadError } = await supabase.storage
                .from('corralon')
                .upload(fileName, buffer, {
                  contentType: 'image/jpeg',
                  cacheControl: '3600',
                  upsert: true,
                });

              if (! uploadError) {
                const { data:  urlData } = supabase.storage
                  .from('corralon')
                  .getPublicUrl(fileName);

                await supabase.from('fotos_corralon').insert({
                  corralon_registro_id: data. id,
                  tipo:  'ingreso',
                  url: urlData. publicUrl,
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
        .update({ disponible:  true })
        .eq('id', solicitud.grua_id);

      console.log(`✅ Grúa ${solicitud. gruas?.numero} liberada y disponible`);
    }

    console.log('\n🎉 ========================================');
    console.log('🎉 Proceso completado exitosamente');
    console.log(`🎉 Registros:  ${registros.length}`);
    console.log(`🎉 Fotos guardadas: ${totalFotosGuardadas}`);
    console.log('🎉 ========================================\n');

    res.json({
      success: true,
      message: 'Vehículos registrados en corralón',
      registros:  registros.length,
      folios,
      fotos_guardadas: totalFotosGuardadas,
      corralon: corralon. nombre,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// VEHÍCULOS EN CORRALÓN
// =============================================

app.get('/api/corralon', async (req, res) => {
  try {
    const { data: vehiculos, error } = await supabase
      .from('corralon')
      .select('*, corralones(nombre, direccion)')
      .order('fecha_ingreso', { ascending: false });
    if (error) throw error;
    res.json({ success: true, total: vehiculos?.length || 0, vehiculos:  vehiculos || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// LIBERAR VEHÍCULO DEL CORRALÓN (CON FOTOS)
// =============================================

app.patch('/api/corralon/:id/liberar', async (req, res) => {
  try {
    const { id } = req.params;
    const { fotos_liberacion } = req. body;

    console.log('\n🔓 ========================================');
    console.log('🔓 Liberando vehículo');
    console.log(`🔓 ID: ${id}`);
    console.log(`📷 Fotos de liberación: ${fotos_liberacion?. length || 0}`);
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
      return res.json({ success: false, error:  'Este vehículo ya fue liberado' });
    }

    let totalFotosGuardadas = 0;

    if (fotos_liberacion && fotos_liberacion.length > 0) {
      console.log(`📷 Guardando ${fotos_liberacion.length} fotos de liberación...`);

      for (let i = 0; i < fotos_liberacion.length; i++) {
        try {
          let base64Data = fotos_liberacion[i];
          if (base64Data. includes(',')) {
            base64Data = base64Data.split(',')[1];
          }
          base64Data = base64Data.replace(/\s/g, '');

          const buffer = Buffer.from(base64Data, 'base64');

          if (buffer. length < 1000) continue;

          const fileName = `liberacion/${registro.folio_remision}/foto_${i + 1}_${Date.now()}.jpg`;

          const { error: uploadError } = await supabase.storage
            .from('corralon')
            .upload(fileName, buffer, {
              contentType: 'image/jpeg',
              cacheControl:  '3600',
              upsert:  true,
            });

          if (!uploadError) {
            const { data: urlData } = supabase.storage
              .from('corralon')
              .getPublicUrl(fileName);

            await supabase.from('fotos_corralon').insert({
              corralon_registro_id:  id,
              tipo:  'liberacion',
              url: urlData.publicUrl,
              descripcion:  `Foto de liberación ${i + 1}`,
            });

            totalFotosGuardadas++;
            console. log(`✅ Foto liberación ${i + 1} guardada`);
          } else {
            console.error(`❌ Error subiendo foto ${i + 1}: `, uploadError);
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

    console. log('✅ Vehículo liberado');
    console.log(`   Folio: ${registro.folio_remision}`);

    if (registro.corralon_id) {
      const { data: corralon } = await supabase
        . from('corralones')
        .select('vehiculos_actuales')
        .eq('id', registro.corralon_id)
        .single();

      if (corralon && corralon.vehiculos_actuales > 0) {
        await supabase
          .from('corralones')
          .update({
            vehiculos_actuales:  corralon.vehiculos_actuales - 1,
          })
          .eq('id', registro. corralon_id);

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
    console. error('❌ Error:', error);
    res.status(500).json({ success: false, error:  error.message });
  }
});

// =============================================
// OBTENER FOTOS DE UN VEHÍCULO EN CORRALÓN
// =============================================

app.get('/api/corralon/:id/fotos', async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo } = req.query;

    let query = supabase
      . from('fotos_corralon')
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
    res.status(500).json({ success: false, error:  error.message });
  }
});

// =============================================
// VEHÍCULOS
// =============================================

app.get('/api/vehiculos/:placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { data: vehiculo, error } = await supabase
      .from('vehiculos')
      .select('*')
      .eq('placa', placa. toUpperCase())
      .single();

    if (error || !vehiculo) {
      return res. status(404).json({ success: false, message: 'Vehículo no encontrado' });
    }
    res.json({ success: true, vehiculo });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
// =============================================
// HISTORIAL DE VEHÍCULO
// =============================================

app.get('/api/vehiculos/:placa/historial', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data:  vehiculo } = await supabase
      .from('vehiculos')
      .select('id, placa, marca, modelo, color')
      .eq('placa', placa. toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({
        success: true,
        encontrado: false,
        placa:  placa.toUpperCase(),
        multas: [],
        total: 0,
        pendientes: 0,
        montoTotal: 0,
      });
    }

    const { data: multas, error } = await supabase
      . from('multas')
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
        monto:  multas[0]. monto_final,
      } : null,
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error:  error.message });
  }
});
// =============================================
// ESTADÍSTICAS PARA ADMIN
// =============================================

app.get('/api/admin/stats', async (req, res) => {
  try {
    const hoy = new Date().toISOString().split('T')[0];

    const { data:  multas } = await supabase. from('multas').select('*');
    const multasHoy = multas?. filter((m) => m.created_at?. startsWith(hoy)).length || 0;
    const multasPendientes = multas?. filter((m) => m.estatus === 'pendiente').length || 0;
    const multasPagadas = multas?.filter((m) => m.estatus === 'pagada').length || 0;
    const ingresos = multas?.filter((m) => m.estatus === 'pagada').reduce((sum, m) => sum + (m.monto_final || 0), 0) || 0;

    const { data:  gruas } = await supabase.from('gruas').select('*');
    const gruasDisponibles = gruas?.filter((g) => g.disponible).length || 0;
    const gruasActivas = gruas?.filter((g) => !g.disponible).length || 0;

    const { data: corralon } = await supabase.from('corralon').select('*');
    const vehiculosRetenidos = corralon?.filter((v) => v.estatus === 'ingresado' || v.estatus === 'pendiente_pago' || v.estatus === 'listo_liberar').length || 0;

    const { data: usuarios } = await supabase.from('usuarios').select('*');
    const totalUsuarios = usuarios?. length || 0;

    res.json({
      success:  true,
      stats: {
        multas: {
          total: multas?.length || 0,
          hoy: multasHoy,
          pendientes: multasPendientes,
          pagadas: multasPagadas,
          ingresos,
        },
        gruas: {
          total: gruas?.length || 0,
          disponibles: gruasDisponibles,
          activas: gruasActivas,
        },
        corralon: {
          vehiculosRetenidos,
          total: corralon?. length || 0,
        },
        usuarios: {
          total: totalUsuarios,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// RUTA PRINCIPAL
// =============================================

app.get('/', (req, res) => {
  res. json({
    mensaje: '🚗 API Multas de Tránsito v4.0',
    estado: 'Funcionando',
    fecha: new Date().toISOString(),
    endpoints: {
      auth: ['/api/auth/login', '/api/auth/register'],
      multas: ['/api/multas', '/api/multas/: id', '/api/multas/folio/: folio', '/api/multas/placa/:placa', '/api/multas/:id/firmas'],
      parquimetros: ['/api/parquimetros/: placa', '/api/parquimetros'],
      gruas:  ['/api/gruas', '/api/gruas/disponibles'],
      solicitudes:  ['/api/solicitudes-grua', '/api/solicitudes-grua/:id/recibir', '/api/solicitudes-grua/:id/cancelar'],
      corralon: ['/api/corralon', '/api/corralon/:id/liberar', '/api/corralon/:id/fotos'],
      corralones: ['/api/corralones'],
      admin: ['/api/admin/stats'],
    },
  });
});

const PORT = process.env.PORT || 3000;
app. listen(PORT, () => {
  console.log('\n🚀 ========================================');
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
  console.log('🚀 API Multas de Tránsito v4.0');
  console.log('🚀 ========================================\n');
});