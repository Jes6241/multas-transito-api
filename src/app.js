const express = require('express');
const cors = require('cors');

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const routes = require('./routes');

const app = express();

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Montar todas las rutas bajo /api
app.use('/api', routes);

// Ruta principal
app.get('/', (req, res) => {
  res.json({
    mensaje: '🚗 API Multas de Tránsito v4.0',
    estado: 'Funcionando',
    fecha: new Date().toISOString(),
    endpoints: {
      auth: ['/api/auth/login', '/api/auth/register'],
      multas: ['/api/multas', '/api/multas/:id', '/api/multas/folio/:folio', '/api/multas/placa/:placa', '/api/multas/:id/firmas'],
      parquimetros: ['/api/parquimetros/:placa', '/api/parquimetros'],
      gruas: ['/api/gruas', '/api/gruas/disponibles'],
      solicitudes: ['/api/solicitudes-grua', '/api/solicitudes-grua/:id/recibir', '/api/solicitudes-grua/:id/cancelar'],
      corralon: ['/api/corralon', '/api/corralon/:id/liberar', '/api/corralon/:id/fotos'],
      corralones: ['/api/corralones/catalogo'],
      vehiculos: ['/api/vehiculos/:placa', '/api/vehiculos/:placa/historial'],
      admin: ['/api/admin/stats'],
      usuarios: [
        '/api/usuarios/:id/vehiculos',
        '/api/usuarios/:id/multas',
        '/api/usuarios/:id/pagos',
        '/api/usuarios/:id/impugnaciones'
      ],
    },
  });
});

// Iniciar servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('\n🚀 ========================================');
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
  console.log('🚀 API Multas de Tránsito v4.0');
  console.log('🚀 ========================================\n');
});
