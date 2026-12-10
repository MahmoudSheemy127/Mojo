import { PrismaService } from './prisma.service';

describe('Prisma shutdown work ordering', () => {
  it('waits for registered background work before disconnecting', async () => {
    const prisma = new PrismaService();
    const disconnect = jest.spyOn(prisma, '$disconnect').mockResolvedValue(undefined);
    let finishWork!: () => void;
    const work = new Promise<void>((resolve) => {
      finishWork = resolve;
    });
    prisma.registerShutdownTask(() => work);
    const shuttingDown = prisma.onModuleDestroy();
    await Promise.resolve();
    expect(disconnect).not.toHaveBeenCalled();
    finishWork();
    await shuttingDown;
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
