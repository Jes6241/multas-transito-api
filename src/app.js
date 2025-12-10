const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

// Cargar . env solo en desarrollo
if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Conectar a Supabase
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

    const { data:  usuario, error } = await supabase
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
    res.status(500).json({ success: false, error: error.message });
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
      .select(`
        *,
        vehiculos (id, placa, marca, modelo, color),
        evidencias (id, tipo, url, descripcion)
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, total:  multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/folio/: folio', async (req, res) => {
  try {
    const { folio } = req. params;

    const { data:  multa, error } = await supabase
      .from('multas')
      .select(`
        *,
        vehiculos (id, placa, marca, modelo, color),
        evidencias (id, tipo, url, descripcion)
      `)
      .eq('folio', folio)
      .single();

    if (error || !multa) {
      return res. status(404).json({ success: false, message: 'Multa no encontrada' });
    }

    res.json({ success: true, multa });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/multas/placa/:placa', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data:  vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa. toUpperCase())
      .single();

    if (!vehiculo) {
      return res.json({ success: true, multas: [] });
    }

    const { data: multas, error } = await supabase
      .from('multas')
      .select(`
        *,
        vehiculos (id, placa, marca, modelo, color),
        evidencias (id, tipo, url, descripcion)
      `)
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// CREAR MULTA CON EVIDENCIAS
app.post('/api/multas', async (req, res) => {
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
      fotos
    } = req. body;

    const folio = `MUL-${Date. now().toString(36).toUpperCase()}`;

    // Buscar o crear vehículo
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

    // Crear multa
    const { data:  multa, error:  errorMulta } = await supabase
      . from('multas')
      .insert({
        folio,
        vehiculo_id,
        agente_id:  agente_id || null,
        tipo_infraccion,
        descripcion:  descripcion || tipo_infraccion,
        monto:  monto || 0,
        descuento:  descuento || 0,
        monto_final:  monto_final || monto || 0,
        direccion,
        latitud:  latitud || null,
        longitud:  longitud || null,
        estatus: 'pendiente',
        linea_captura: `LC${Date.now().toString().slice(-12)}`,
        fecha_vencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      })
      .select()
      .single();

    if (errorMulta) throw errorMulta;

    // Subir fotos y crear evidencias
    const evidenciasCreadas = [];
    if (fotos && fotos. length > 0) {
      for (let i = 0; i < fotos. length; i++) {
        try {
          const fileName = `multas/${folio}/evidencia_${i + 1}_${Date.now()}.jpg`;
          const buffer = Buffer.from(fotos[i], 'base64');

          const { error: uploadError } = await supabase. storage
            .from('evidencias')
            .upload(fileName, buffer, { contentType: 'image/jpeg', upsert: true });

          if (! uploadError) {
            const { data: urlData } = supabase.storage
              .from('evidencias')
              .getPublicUrl(fileName);

            const { data: evidencia } = await supabase
              .from('evidencias')
              .insert({
                multa_id: multa.id,
                tipo:  'foto',
                url:  urlData.publicUrl,
                descripcion: `Evidencia ${i + 1}`,
                tamanio: buffer.length,
              })
              .select()
              .single();

            if (evidencia) evidenciasCreadas. push(evidencia);
          }
        } catch (e) {
          console.error('Error foto:', e);
        }
      }
    }

    res.json({
      success: true,
      multa: { ... multa, evidencias: evidenciasCreadas },
      mensaje: `Multa ${folio} creada con ${evidenciasCreadas.length} evidencia(s)`,
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// GRÚAS (Catálogo)
// =============================================

app.get('/api/gruas', async (req, res) => {
  try {
    const { data: gruas, error } = await supabase
      .from('gruas')
      .select('*')
      .order('numero');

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

    res.json({ success: true, total: gruas?.length || 0, gruas:  gruas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// SOLICITUDES DE GRÚA
// =============================================

app.get('/api/solicitudes-grua', async (req, res) => {
  try {
    const { data: solicitudes, error } = await supabase
      .from('solicitudes_grua')
      .select(`
        *,
        gruas (id, numero, placa, operador_nombre, operador_telefono)
      `)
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
      .select(`
        *,
        gruas (id, numero, placa, operador_nombre, operador_telefono)
      `)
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
    const {
      agente_id,
      grua_id,
      multa_id,
      ubicacion,
      latitud,
      longitud,
      notas,
      vehiculos
    } = req. body;

    // Crear solicitud
    const { data:  solicitud, error } = await supabase
      .from('solicitudes_grua')
      .insert({
        agente_id,
        grua_id,
        multa_id:  multa_id || null,
        ubicacion,
        latitud,
        longitud,
        notas:  notas || JSON.stringify(vehiculos),
        estatus: 'pendiente',
      })
      .select(`
        *,
        gruas (id, numero, placa, operador_nombre, operador_telefono)
      `)
      .single();

    if (error) throw error;

    // Marcar grúa como no disponible
    await supabase
      .from('gruas')
      .update({ disponible: false })
      .eq('id', grua_id);

    res.json({ success: true, solicitud });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error: error. message });
  }
});

app.patch('/api/solicitudes-grua/: id', async (req, res) => {
  try {
    const { id } = req.params;
    const { estatus } = req. body;

    const { data: solicitud, error } = await supabase
      .from('solicitudes_grua')
      .update({ estatus, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(`
        *,
        gruas (id, numero, placa, operador_nombre, operador_telefono)
      `)
      .single();

    if (error) throw error;

    // Si se completó o canceló, liberar la grúa
    if (estatus === 'completada' || estatus === 'cancelada') {
      await supabase
        .from('gruas')
        .update({ disponible: true })
        .eq('id', solicitud.grua_id);
    }

    res.json({ success: true, solicitud });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// VEHÍCULOS
// =============================================

app.get('/api/vehiculos/: placa', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data: vehiculo, error } = await supabase
      . from('vehiculos')
      .select('*')
      .eq('placa', placa.toUpperCase())
      .single();

    if (error || !vehiculo) {
      return res. status(404).json({ success: false, message: 'Vehículo no encontrado' });
    }

    res. json({ success: true, vehiculo });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// RUTA PRINCIPAL
// =============================================

app.get('/', (req, res) => {
  res. json({
    mensaje: '🚗 API Multas de Tránsito v2.0',
    estado: 'Funcionando',
    endpoints: {
      auth: ['POST /api/auth/login', 'POST /api/auth/register'],
      multas:  ['GET /api/multas', 'GET /api/multas/folio/: folio', 'GET /api/multas/placa/:placa', 'POST /api/multas'],
      gruas: ['GET /api/gruas', 'GET /api/gruas/disponibles'],
      solicitudes: ['GET /api/solicitudes-grua', 'GET /api/solicitudes-grua/hoy', 'POST /api/solicitudes-grua', 'PATCH /api/solicitudes-grua/: id'],
      vehiculos: ['GET /api/vehiculos/:placa'],
    },
  });
});

// =============================================
// INICIAR SERVIDOR
// =============================================

const PORT = process.env. PORT || 3000;
app.listen(PORT, () => {
  console. log(`🚀 Servidor corriendo en puerto ${PORT}`);
  console.log(`📍 URL: http://localhost:${PORT}`);
});