import { Router, type NextFunction, type Request, type Response } from 'express';
import { prisma } from '../../config/prisma.js';

export function createSpecializationsRouter(db: typeof prisma = prisma): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const specializations = await db.specialization.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
        },
        orderBy: { name: 'asc' },
      });

      specializations.sort((a, b) => {
        if (a.slug === 'others') return 1;
        if (b.slug === 'others') return -1;
        return a.name.localeCompare(b.name);
      });

      res.status(200).json({
        success: true,
        data: { specializations },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
