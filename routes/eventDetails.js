const router = require('express').Router();
const promoter = require('../services/promoter');
const { requireAdmin } = require('../middleware/auth');
router.get('/:type/:id', async (req, res, next) => { try { res.json(await promoter.details(req.params.type, req.params.id)); } catch (error) { next(error); } });
router.put('/:type/:id', requireAdmin, async (req, res, next) => { try { res.json(await promoter.saveDetails(req.params.type, req.params.id, req.body)); } catch (error) { next(error); } });
module.exports = router;
