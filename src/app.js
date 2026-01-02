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

app.post('/api/auth/login', async (req, res) => {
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
// MULTAS - OBTENER
// =============================================

app.get('/api/multas', async (req, res) => {
  try {
    const { data: multas, error } = await supabase
      . from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, total: multas. length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/folio/:folio', async (req, res) => {
  try {
    const { folio } = req.params;
    const { data:  multa, error } = await supabase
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

app.get('/api/multas/: id', async (req, res) => {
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

    const { data: multas, error } = await supabase
      .from('multas')
      .select('*, vehiculos(id, placa, marca, modelo, color), evidencias(id, tipo, url, descripcion)')
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// MULTAS - CREAR
// =============================================

app.post('/api/multas', async (req, res) => {
  try {
    const {
      placa, tipo_infraccion, descripcion, monto, monto_final, descuento,
      direccion, latitud, longitud, agente_id, fotos, firma_agente, firma_infractor,
    } = req.body;

    console.log('\n📝 ========================================');
    console.log('📝 Creando nueva multa');
    console.log(`📝 Placa: ${placa}`);
    console.log(`📷 Fotos: ${fotos?. length || 0}`);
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
        longitud: longitud || null,
        estatus: 'pendiente',
        linea_captura:  `LC${Date.now().toString().slice(-12)}`,
        fecha_vencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        firma_agente: firma_agente || null,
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
      for (let i = 0; i < fotos.length; i++) {
        try {
          let base64Data = fotos[i];
          if (base64Data. includes(',')) base64Data = base64Data.split(',')[1];
          base64Data = base64Data.replace(/\s/g, '');
          const buffer = Buffer.from(base64Data, 'base64');
          if (buffer.length < 1000) continue;

          const fileName = `multas/${folio}/evidencia_${i + 1}_${Date.now()}.jpg`;
          const { error:  uploadError } = await supabase.storage
            .from('evidencias')
            .upload(fileName, buffer, { contentType: 'image/jpeg', cacheControl: '3600', upsert: true });

          if (! uploadError) {
            const { data: urlData } = supabase.storage. from('evidencias').getPublicUrl(fileName);
            const { data: evidencia } = await supabase
              .from('evidencias')
              .insert({ multa_id: multa.id, tipo:  'foto', url: urlData.publicUrl, descripcion:  `Evidencia ${i + 1}`, tamanio: buffer.length })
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

    console.log(`🎉 Multa ${folio} creada exitosamente\n`);

    res.json({
      success:  true,
      multa: { ... multa, evidencias: evidenciasCreadas },
      mensaje: `Multa ${folio} creada`,
    });
  } catch (error) {
    console. error('❌ Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// MULTAS - ACTUALIZAR
// =============================================

app.put('/api/multas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    console.log('\n📝 Actualizando multa:', id);

    const camposPermitidos = [
      'estatus',
      'linea_captura',
      'vigencia_linea_captura',
      'fecha_vencimiento',
      'fecha_pago',
      'metodo_pago',
      'monto_pagado',
      'comprobante_url',
      'comprobante_estatus',
      'descripcion',
      'monto_final',
    ];

    const datosActualizar = {};
    for (const campo of camposPermitidos) {
      if (updateData[campo] !== undefined) {
        datosActualizar[campo] = updateData[campo];
      }
    }
    datosActualizar. updated_at = new Date().toISOString();

    const { data, error } = await supabase
      . from('multas')
      .update(datosActualizar)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    console.log('✅ Multa actualizada');
    res.json({ success: true, multa: data });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// MULTAS - GUARDAR FIRMAS
// =============================================

app.patch('/api/multas/:id/firmas', async (req, res) => {
  try {
    const { id } = req.params;
    const { firma_agente, firma_infractor } = req.body;

    console.log('\n✍️ Guardando firmas para multa:', id);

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

    if (error) throw error;

    console.log('✅ Firmas guardadas');
    res.json({ success: true, message: 'Firmas guardadas', multa: data });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// PAGOS - REGISTRAR
// =============================================

app.post('/api/pagos', async (req, res) => {
  try {
    const { multa_id, monto, metodo_pago, numero_comprobante, pago_en_sitio, agente_cobro_id } = req. body;

    console.log('\n💰 Registrando pago');
    console.log('💰 Multa:', multa_id);
    console.log('💰 Monto:', monto);
    console.log('💰 Método:', metodo_pago);

    // Verificar multa
    const { data: multa, error: errorMulta } = await supabase
      . from('multas')
      .select('*')
      .eq('id', multa_id)
      .single();

    if (errorMulta || !multa) {
      return res.status(404).json({ success: false, message: 'Multa no encontrada' });
    }

    if (multa.estatus === 'pagada') {
      return res.status(400).json({ success: false, message: 'Esta multa ya fue pagada' });
    }

    const numComprobante = numero_comprobante || `PAG-${Date.now().toString(36).toUpperCase()}`;

    // Crear pago
    const { data: pago, error: errorPago } = await supabase
      .from('pagos')
      .insert({
        multa_id,
        monto,
        metodo_pago,
        numero_comprobante:  numComprobante,
        estatus: metodo_pago === 'tarjeta' ? 'completado' : 'pendiente',
        pago_en_sitio:  pago_en_sitio || false,
        agente_cobro_id:  agente_cobro_id || null,
        fecha_pago: new Date().toISOString(),
      })
      .select()
      .single();

    if (errorPago) throw errorPago;

    // Actualizar multa
    const estatusMulta = metodo_pago === 'tarjeta' ? 'pagada' : 'pendiente_validacion';

    await supabase
      .from('multas')
      .update({
        estatus: estatusMulta,
        fecha_pago: metodo_pago === 'tarjeta' ? new Date().toISOString() : null,
        metodo_pago,
        monto_pagado: monto,
        updated_at: new Date().toISOString(),
      })
      .eq('id', multa_id);

    console.log('✅ Pago registrado:', numComprobante);

    res.json({
      success:  true,
      pago,
      numero_comprobante:  numComprobante,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// PAGOS - SUBIR COMPROBANTE
// =============================================

app. post('/api/multas/:id/comprobante', async (req, res) => {
  try {
    const { id } = req.params;
    const { comprobante_base64, tipo_archivo, metodo_pago, linea_captura, monto } = req.body;

    console.log('\n📤 Subiendo comprobante');
    console.log('📤 Multa:', id);
    console.log('📤 Tipo:', tipo_archivo);

    const { data:  multa } = await supabase
      .from('multas')
      .select('folio')
      .eq('id', id)
      .single();

    if (!multa) {
      return res.status(404).json({ success: false, message: 'Multa no encontrada' });
    }

    let comprobanteUrl = null;

    if (comprobante_base64) {
      let base64Data = comprobante_base64;
      if (base64Data. includes(',')) {
        base64Data = base64Data. split(',')[1];
      }

      const buffer = Buffer.from(base64Data, 'base64');
      const extension = tipo_archivo === 'pdf' ? 'pdf' : 'jpg';
      const contentType = tipo_archivo === 'pdf' ? 'application/pdf' : 'image/jpeg';
      const fileName = `comprobantes/${multa.folio}/comprobante_${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        . from('evidencias')
        .upload(fileName, buffer, { contentType, upsert: true });

      if (! uploadError) {
        const { data:  urlData } = supabase.storage. from('evidencias').getPublicUrl(fileName);
        comprobanteUrl = urlData.publicUrl;
        console.log('✅ Archivo subido:', comprobanteUrl);
      } else {
        console.error('❌ Error subiendo:', uploadError);
      }
    }

    // Actualizar multa
    await supabase
      .from('multas')
      .update({
        comprobante_url:  comprobanteUrl,
        comprobante_estatus: 'pendiente_revision',
        metodo_pago,
        monto_pagado: monto,
        estatus: 'pendiente_validacion',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    // Registrar pago
    await supabase
      .from('pagos')
      .insert({
        multa_id: id,
        monto,
        metodo_pago,
        numero_comprobante: linea_captura,
        estatus:  'pendiente',
        pago_en_sitio:  false,
        fecha_pago: new Date().toISOString(),
      });

    console.log('✅ Comprobante procesado');

    res.json({
      success: true,
      message: 'Comprobante enviado.  Se validará en 24-48 horas.',
      comprobante_url: comprobanteUrl,
    });
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// PAGOS - VALIDAR (ADMIN)
// =============================================

app.patch('/api/multas/:id/validar-pago', async (req, res) => {
  try {
    const { id } = req. params;
    const { aprobado } = req.body;

    console.log('\n✅ Validando pago:', id, aprobado ?  'APROBADO' :  'RECHAZADO');

    if (aprobado) {
      await supabase
        .from('multas')
        .update({
          estatus: 'pagada',
          comprobante_estatus: 'aprobado',
          fecha_pago: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      await supabase
        .from('pagos')
        .update({ estatus: 'completado' })
        .eq('multa_id', id)
        .eq('estatus', 'pendiente');

      console.log('✅ Pago aprobado');
    } else {
      await supabase
        .from('multas')
        .update({
          estatus: 'pendiente',
          comprobante_estatus: 'rechazado',
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      await supabase
        .from('pagos')
        .update({ estatus:  'rechazado' })
        .eq('multa_id', id)
        .eq('estatus', 'pendiente');

      console.log('❌ Pago rechazado');
    }

    res.json({ success: true, message: aprobado ? 'Pago aprobado' : 'Pago rechazado' });
  } catch (error) {
    console. error('❌ Error:', error);
    res.status(500).json({ success: false, error:  error.message });
  }
});

// =============================================
// PAGOS - PENDIENTES DE VALIDACIÓN (ADMIN)
// =============================================

app.get('/api/pagos/pendientes', async (req, res) => {
  try {
    const { data: multas, error } = await supabase
      . from('multas')
      .select('*, vehiculos(placa, marca, modelo)')
      .eq('comprobante_estatus', 'pendiente_revision')
      .order('updated_at', { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      total: multas?. length || 0,
      multas:  multas || [],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// PARQUÍMETROS
// =============================================

app.get('/api/parquimetros/: placa', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data:  registro, error } = await supabase
      . from('parquimetros')
      .select('*')
      .eq('placa', placa. toUpperCase())
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error || !registro) {
      return res.json({
        success: true,
        encontrado: false,
        mensaje: 'No se encontró registro de pago para esta placa',
        placa:  placa.toUpperCase(),
      });
    }

    const ahora = new Date();
    const horaFin = new Date(registro.hora_fin);
    const tiempoRestanteMs = horaFin - ahora;
    const tiempoRestanteMin = Math.floor(tiempoRestanteMs / 60000);
    const expirado = tiempoRestanteMs <= 0;

    res.json({
      success: true,
      encontrado:  true,
      placa: registro.placa,
      zona: registro.zona,
      expirado,
      tiempo_restante_min: expirado ? 0 : tiempoRestanteMin,
      estatus: expirado ? 'expirado' : 'activo',
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/parquimetros', async (req, res) => {
  try {
    const { placa, zona, ubicacion, tiempo_minutos, monto } = req.body;

    const horaInicio = new Date();
    const horaFin = new Date(horaInicio. getTime() + (tiempo_minutos * 60000));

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

    res.json({ success: true, mensaje: 'Pago registrado', registro: data });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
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
    const { data:  gruas, error } = await supabase
      .from('gruas')
      .select('*')
      .eq('disponible', true)
      .order('numero');
    if (error) throw error;
    res.json({ success: true, total: gruas?. length || 0, gruas: gruas || [] });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// CORRALONES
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
    res.json({ success: true, total: solicitudes?.length || 0, solicitudes:  solicitudes || [] });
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
      .order('created_at', { ascending:  false });
    if (error) throw error;
    res. json({ success: true, total: solicitudes?.length || 0, solicitudes: solicitudes || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

app.post('/api/solicitudes-grua', async (req, res) => {
  try {
    const { agente_id, grua_id, multa_id, ubicacion, latitud, longitud, notas, vehiculos } = req.body;

    const { data: solicitud, error } = await supabase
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

    await supabase. from('gruas').update({ disponible: false }).eq('id', grua_id);

    res.json({ success: true, solicitud, mensaje: 'Grúa solicitada exitosamente' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/solicitudes-grua/: id/cancelar', async (req, res) => {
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
    res. status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// RECIBIR VEHÍCULO EN CORRALÓN
// =============================================

app.post('/api/solicitudes-grua/: id/recibir', async (req, res) => {
  try {
    const { id } = req.params;
    const { corralon_id, personal_id, fotos_ingreso } = req.body;

    console.log('\n📥 Recibiendo vehículo en corralón');

    const { data:  solicitud, error:  errorSol } = await supabase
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

    const { data: corralon } = await supabase
      .from('corralones')
      .select('*')
      .eq('id', corralon_id)
      .single();

    if (!corralon) {
      return res.status(404).json({ success: false, error:  'Corralón no encontrado' });
    }

    let vehiculos = [];
    try {
      vehiculos = JSON.parse(solicitud.notas || '[]');
    } catch {
      vehiculos = [];
    }

    const folios = [];
    const registros = [];

    for (const vehiculo of vehiculos) {
      const folioRemision = `REM-${Date.now().toString(36).toUpperCase()}`;
      const tarjetonResguardo = `TRG-${Math.random().toString(36).substr(2, 8).toUpperCase()}`;

      const { data, error:  errorInsert } = await supabase
        .from('corralon')
        .insert({
          multa_id: vehiculo.multa_id || solicitud.multa_id || null,
          folio_remision:  folioRemision,
          tarjeton_resguardo:  tarjetonResguardo,
          ubicacion: solicitud.ubicacion,
          direccion_corralon: corralon.direccion,
          fecha_ingreso: new Date().toISOString(),
          estatus: 'ingresado',
          grua_id: solicitud.grua_id,
          personal_id: personal_id || solicitud.agente_id,
          corralon_id,
          solicitud_grua_id: solicitud.id,
        })
        .select()
        .single();

      if (! errorInsert) {
        folios.push(folioRemision);
        registros.push(data);
      }
    }

    await supabase
      .from('corralones')
      .update({ vehiculos_actuales: (corralon.vehiculos_actuales || 0) + vehiculos.length })
      .eq('id', corralon_id);

    await supabase
      .from('solicitudes_grua')
      .update({ estatus: 'completada', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (solicitud.grua_id) {
      await supabase. from('gruas').update({ disponible:  true }).eq('id', solicitud.grua_id);
    }

    res.json({
      success: true,
      message: 'Vehículos registrados en corralón',
      registros:  registros.length,
      folios,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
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

app.patch('/api/corralon/:id/liberar', async (req, res) => {
  try {
    const { id } = req.params;

    const { data:  registro } = await supabase
      .from('corralon')
      .select('*, corralones(*)')
      .eq('id', id)
      .single();

    if (!registro) {
      return res.status(404).json({ success: false, error: 'Registro no encontrado' });
    }

    if (registro.estatus === 'liberado') {
      return res.json({ success: false, error:  'Este vehículo ya fue liberado' });
    }

    await supabase
      .from('corralon')
      .update({
        estatus: 'liberado',
        fecha_liberacion: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (registro.corralon_id) {
      const { data: corralon } = await supabase
        . from('corralones')
        .select('vehiculos_actuales')
        .eq('id', registro.corralon_id)
        .single();

      if (corralon && corralon.vehiculos_actuales > 0) {
        await supabase
          .from('corralones')
          .update({ vehiculos_actuales: corralon.vehiculos_actuales - 1 })
          .eq('id', registro.corralon_id);
      }
    }

    res.json({ success: true, message: 'Vehículo liberado', folio: registro.folio_remision });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/corralon/: id/fotos', async (req, res) => {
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

    res.json({ success: true, total: fotos?.length || 0, fotos: fotos || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// VEHÍCULOS
// =============================================

app.get('/api/vehiculos/: placa', async (req, res) => {
  try {
    const { placa } = req.params;
    const { data:  vehiculo, error } = await supabase
      .from('vehiculos')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .single();

    if (error || !vehiculo) {
      return res. status(404).json({ success: false, message: 'Vehículo no encontrado' });
    }
    res.json({ success: true, vehiculo });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/vehiculos/: placa/historial', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data:  vehiculo } = await supabase
      .from('vehiculos')
      .select('id, placa, marca, modelo, color')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({
        success: true,
        encontrado: false,
        placa: placa. toUpperCase(),
        multas: [],
        total:  0,
      });
    }

    const { data:  multas, error } = await supabase
      . from('multas')
      .select('*')
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const pendientes = multas.filter(m => m.estatus === 'pendiente').length;
    const montoTotal = multas. filter(m => m. estatus === 'pendiente').reduce((sum, m) => sum + (m.monto_final || 0), 0);

    res.json({
      success: true,
      encontrado: true,
      vehiculo,
      multas,
      total: multas.length,
      pendientes,
      montoTotal,
    });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// ESTADÍSTICAS ADMIN
// =============================================

app.get('/api/admin/stats', async (req, res) => {
  try {
    const hoy = new Date().toISOString().split('T')[0];

    const { data:  multas } = await supabase. from('multas').select('*');
    const multasHoy = multas?. filter((m) => m.created_at?. startsWith(hoy)).length || 0;
    const multasPendientes = multas?.filter((m) => m.estatus === 'pendiente').length || 0;
    const multasPagadas = multas?.filter((m) => m.estatus === 'pagada').length || 0;
    const ingresos = multas?.filter((m) => m.estatus === 'pagada').reduce((sum, m) => sum + (m.monto_final || 0), 0) || 0;

    const { data:  gruas } = await supabase.from('gruas').select('*');
    const gruasDisponibles = gruas?.filter((g) => g.disponible).length || 0;

    const { data:  corralon } = await supabase.from('corralon').select('*');
    const vehiculosRetenidos = corralon?.filter((v) => v.estatus !== 'liberado').length || 0;

    const { data: usuarios } = await supabase.from('usuarios').select('*');

    res.json({
      success: true,
      stats: {
        multas: { total: multas?. length || 0, hoy:  multasHoy, pendientes: multasPendientes, pagadas: multasPagadas, ingresos },
        gruas:  { total: gruas?.length || 0, disponibles: gruasDisponibles },
        corralon: { vehiculosRetenidos },
        usuarios:  { total: usuarios?. length || 0 },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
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
      multas: [
        '/api/multas',
        '/api/multas/: id',
        '/api/multas/:id (PUT)',
        '/api/multas/folio/: folio',
        '/api/multas/placa/:placa',
        '/api/multas/: id/firmas',
        '/api/multas/:id/comprobante',
        '/api/multas/:id/validar-pago',
      ],
      pagos: ['/api/pagos', '/api/pagos/pendientes'],
      parquimetros: ['/api/parquimetros/: placa', '/api/parquimetros'],
      gruas:  ['/api/gruas', '/api/gruas/disponibles'],
      solicitudes: ['/api/solicitudes-grua', '/api/solicitudes-grua/:id/recibir', '/api/solicitudes-grua/:id/cancelar'],
      corralon: ['/api/corralon', '/api/corralon/:id/liberar', '/api/corralon/:id/fotos'],
      corralones: ['/api/corralones'],
      vehiculos:  ['/api/vehiculos/: placa', '/api/vehiculos/:placa/historial'],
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