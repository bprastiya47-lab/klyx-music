import express from 'express';
import { registerApiRoutes } from '../server/core';

const app = express();
registerApiRoutes(app);

export default app;
