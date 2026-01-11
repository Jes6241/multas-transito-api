const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  try {
    const hoy = new Date().toISOString().split('T')[0];

    const { data: multas } = await supabase.from('multas').select('*');
    const multasHoy = multas?.filter((m) => m.created_at?.startsWith(hoy)).length || 0;
    const multasPendientes = multas?.filter((m) => m.estatus === 'pendiente').length || 0;
    const multasPagadas = multas?.filter((m) => m.estatus === 'pagada').length || 0;
    const ingresos = multas?.filter((m) => m.estatus === 'pagada').reduce((sum, m) => sum + (m.monto_final || 0), 0) || 0;

    const { data: gruas } = await supabase.from('gruas').select('*');
    const gruasDisponibles = gruas?.filter((g) => g.disponible).length || 0;
    const gruasActivas = gruas?.filter((g) => !g.disponible).length || 0;

    const { data: corralon } = await supabase.from('corralon').select('*');
    const vehiculosRetenidos = corralon?.filter((v) => v.estatus === 'ingresado' || v.estatus === 'pendiente_pago' || v.estatus === 'listo_liberar').length || 0;

    const { data: usuarios } = await supabase.from('usuarios').select('*');
    const totalUsuarios = usuarios?.length || 0;

    res.json({
      success: true,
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
          total: corralon?.length || 0,
        },
        usuarios: {
          total: totalUsuarios,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
