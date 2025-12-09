const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { createClient } = require('@supabase/supabase-js');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Configurar Supabase
const supabase = createClient(
  process.env. SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// =============================================
// RUTA PRINCIPAL
// =============================================
app.get('/', (req, res) => {
  res. json({
    status: 'ok',
    message:  '🚗 API Multas de Tránsito funcionando',
    version: '1.0.0',
    endpoints: {
      multas: '/api/multas',
      vehiculos: '/api/vehiculos',
      pagos: '/api/pagos',
      auth: '/api/auth/login, /api/auth/register'
    }
  });
});

// =============================================
// RUTAS DE AUTENTICACIÓN
// =============================================

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message:  'Email y contraseña son requeridos'
      });
    }

    const { data:  usuario, error } = await supabase
      . from('usuarios')
      .select('*')
      .eq('email', email)
      .eq('password', password)
      .eq('activo', true)
      .single();

    if (error || !usuario) {
      return res.status(401).json({
        success: false,
        message:  'Credenciales incorrectas'
      });
    }

    res. json({
      success: true,
      user: {
        id: usuario.identificacion,
        nombre: usuario.nombre,
        email: usuario.email,
        telefono: usuario. telefono,
        rol: usuario.rol
      },
      token: 'token-' + Date. now()
    });
  } catch (error) {
    console.error('Error login:', error);
    res.status(500).json({ success: false, message:  'Error del servidor' });
  }
});

// Registro
app.post('/api/auth/register', async (req, res) => {
  try {
    const { nombre, email, password, telefono } = req. body;

    if (!nombre || !email || ! password) {
      return res.status(400).json({
        success: false,
        message: 'Nombre, email y contraseña son requeridos'
      });
    }

    // Verificar si ya existe
    const { data:  existe } = await supabase
      . from('usuarios')
      .select('identificacion')
      .eq('email', email)
      .single();

    if (existe) {
      return res.status(400).json({
        success: false,
        message: 'El email ya está registrado'
      });
    }

    const { data:  usuario, error } = await supabase
      .from('usuarios')
      .insert({
        nombre,
        email,
        password,
        telefono: telefono || null,
        rol: 'usuario',
        activo: true
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: 'Usuario registrado exitosamente'
    });
  } catch (error) {
    console.error('Error registro:', error);
    res.status(500).json({ success: false, message: 'Error del servidor' });
  }
});

// =============================================
// RUTAS DE MULTAS
// =============================================

// Obtener todas las multas
app.get('/api/multas', async (req, res) => {
  try {
    const { data: multas, error } = await supabase
      . from('multas')
      .select('*, vehiculos(placa, marca, modelo), pagos(*)')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;

    res.json({ success: true, total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Buscar multas por placa
app.get('/api/multas/placa/:placa', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data:  vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa. toUpperCase())
      .single();

    if (!vehiculo) {
      return res.status(404).json({ success: false, error: 'Vehículo no encontrado' });
    }

    const { data: multas, error } = await supabase
      .from('multas')
      .select('*, evidencias(*), pagos(*)')
      .eq('vehiculo_id', vehiculo.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, placa:  placa.toUpperCase(), total: multas.length, multas });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// Buscar multa por folio
app.get('/api/multas/folio/:folio', async (req, res) => {
  try {
    const { folio } = req.params;

    const { data: multa, error } = await supabase
      .from('multas')
      .select('*, vehiculos(*), evidencias(*), pagos(*)')
      .eq('folio', folio)
      .single();

    if (error) {
      return res. status(404).json({ success: false, error: 'Multa no encontrada' });
    }

    res.json({ success: true, multa });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Crear nueva multa
app. post('/api/multas', async (req, res) => {
  try {
    const { placa, tipo_infraccion, descripcion, monto, descuento, direccion, latitud, longitud, agente_id } = req. body;

    // Buscar o crear vehículo
    let { data: vehiculo } = await supabase
      .from('vehiculos')
      .select('id')
      .eq('placa', placa.toUpperCase())
      .single();

    if (!vehiculo) {
      const { data: nuevo } = await supabase
        .from('vehiculos')
        .insert({ placa:  placa.toUpperCase() })
        .select()
        .single();
      vehiculo = nuevo;
    }

    // Generar datos
    const folio = 'MUL-' + Date.now().toString(36).toUpperCase();
    const linea_captura = 'LC' + Date.now();
    const monto_final = monto * (1 - (descuento || 0) / 100);
    const fecha_vencimiento = new Date();
    fecha_vencimiento.setDate(fecha_vencimiento.getDate() + 30);

    const { data: multa, error } = await supabase
      .from('multas')
      .insert({
        folio,
        vehiculo_id: vehiculo.id,
        agente_id,
        tipo_infraccion,
        descripcion,
        monto,
        descuento:  descuento || 0,
        monto_final,
        direccion,
        latitud,
        longitud,
        linea_captura,
        fecha_vencimiento:  fecha_vencimiento.toISOString().split('T')[0]
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({ success: true, message: 'Multa creada', multa });
  } catch (error) {
    res. status(500).json({ success: false, error: error.message });
  }
});

// =============================================
// RUTAS DE VEHÍCULOS
// =============================================

app.get('/api/vehiculos/: placa', async (req, res) => {
  try {
    const { placa } = req.params;

    const { data: vehiculo, error } = await supabase
      . from('vehiculos')
      .select('*, multas(id, folio, estatus, monto_final, created_at)')
      .eq('placa', placa.toUpperCase())
      .single();

    if (error) {
      return res. status(404).json({ success: false, error: 'Vehículo no encontrado' });
    }

    const adeudo = vehiculo.multas
      ?.filter(m => m.estatus === 'pendiente')
      .reduce((sum, m) => sum + parseFloat(m.monto_final || 0), 0) || 0;

    res.json({
      success: true,
      vehiculo,
      resumen: {
        total_multas:  vehiculo.multas?. length || 0,
        multas_pendientes:  vehiculo.multas?. filter(m => m.estatus === 'pendiente').length || 0,
        adeudo_total: adeudo
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error:  error.message });
  }
});

// =============================================
// RUTAS DE PAGOS
// =============================================

app.post('/api/pagos', async (req, res) => {
  try {
    const { multa_id, metodo_pago } = req.body;

    const { data: multa } = await supabase
      .from('multas')
      .select('*')
      .eq('id', multa_id)
      .eq('estatus', 'pendiente')
      .single();

    if (!multa) {
      return res.status(404).json({ success: false, error: 'Multa no encontrada o ya pagada' });
    }

    const numero_comprobante = 'COMP-' + Date. now();

    const { data:  pago, error } = await supabase
      .from('pagos')
      .insert({
        multa_id,
        monto:  multa.monto_final,
        metodo_pago,
        numero_comprobante,
        estatus: 'completado',
        fecha_pago: new Date().toISOString()
      })
      .select()
      .single();

    if (error) throw error;

    await supabase. from('multas').update({ estatus: 'pagada' }).eq('id', multa_id);

    res.json({ success: true, message: 'Pago procesado', pago, comprobante: numero_comprobante });
  } catch (error) {
    res.status(500).json({ success: false, error: error. message });
  }
});

// =============================================
// 404
// =============================================
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Ruta no encontrada' });
});

// =============================================
// INICIAR SERVIDOR
// =============================================
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log('');
  console.log('🚗 ================================');
  console.log('   API MULTAS DE TRÁNSITO');
  console.log('🚗 ================================');
  console.log(`📍 Puerto: ${PORT}`);
  console.log('🚗 ================================');
});