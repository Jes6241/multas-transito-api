const express = require('express');
const router = express.Router();

// Importar todas las rutas
const authRoutes = require('./auth');
const multasRoutes = require('./multas');
const parquimetrosRoutes = require('./parquimetros');
const gruasRoutes = require('./gruas');
const solicitudesGruaRoutes = require('./solicitudesGrua');
const corralonRoutes = require('./corralon');
const vehiculosRoutes = require('./vehiculos');
const adminRoutes = require('./admin');

// Montar rutas
router.use('/auth', authRoutes);
router.use('/multas', multasRoutes);
router.use('/parquimetros', parquimetrosRoutes);
router.use('/gruas', gruasRoutes);
router.use('/solicitudes-grua', solicitudesGruaRoutes);
router.use('/corralon', corralonRoutes);
router.use('/corralones', corralonRoutes); // Alias para catálogo
router.use('/vehiculos', vehiculosRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
