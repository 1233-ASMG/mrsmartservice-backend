import { resolveFrontBase } from '../../../src/modules/auth/application/utils/front-base.js';

describe('resolveFrontBase', () => {
  const original = { FRONT_URL: process.env.FRONT_URL, NODE_ENV: process.env.NODE_ENV };

  afterEach(() => {
    process.env.FRONT_URL = original.FRONT_URL;
    process.env.NODE_ENV = original.NODE_ENV;
  });

  it('usa FRONT_URL sin la barra final', () => {
    process.env.FRONT_URL = '  https://tienda.example.com///  ';
    expect(resolveFrontBase()).toBe('https://tienda.example.com');
  });

  it('sin FRONT_URL en producción usa el front publicado', () => {
    delete process.env.FRONT_URL;
    process.env.NODE_ENV = 'production';
    expect(resolveFrontBase()).toBe('https://mrsmartservice-decad.web.app');
  });

  it('sin FRONT_URL fuera de producción usa localhost', () => {
    process.env.FRONT_URL = '   ';
    process.env.NODE_ENV = 'test';
    expect(resolveFrontBase()).toBe('http://localhost:3000');
  });
});
