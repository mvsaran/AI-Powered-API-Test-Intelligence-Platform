import http from 'http';

const seenOrders = new Set();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const method = req.method.toUpperCase();
  const path = url.pathname;

  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    let parsedBody = null;
    if (body) {
      try { parsedBody = JSON.parse(body); } catch (e) {}
    }

    const send = (statusCode, data) => {
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    // Very basic token check for secured endpoints
    const isSecured = path === '/v1/pets' && method === 'POST' || 
                      path.match(/^\/v1\/pets\/\d+$/) && ['PUT', 'DELETE'].includes(method) ||
                      path === '/v1/store/orders';
    
    if (isSecured) {
      const auth = req.headers.authorization;
      if (!auth) return send(401, { code: 401, message: 'Unauthorized' });
      if (auth !== 'Bearer valid_token') return send(401, { code: 401, message: 'Invalid token' });
    }

    // 1. GET /v1/pets
    if (method === 'GET' && path === '/v1/pets') {
      const limit = url.searchParams.get('limit');
      if (limit) {
        if (isNaN(limit)) return send(400, { code: 400, message: 'Invalid type' });
        const l = parseInt(limit);
        if (l < 1 || l > 100) return send(400, { code: 400, message: 'Boundary error' });
      }
      const status = url.searchParams.get('status');
      if (status && !['available', 'pending', 'sold'].includes(status)) {
        return send(400, { code: 400, message: 'Invalid status value' });
      }
      return send(200, { pets: [ { id: 1, name: 'Buddy', status: 'available' } ] });
    }

    // 2. POST /v1/pets
    if (method === 'POST' && path === '/v1/pets') {
      if (!parsedBody.name || !parsedBody.status) return send(422, { errors: [{ field: 'name/status', message: 'Missing'}] });
      if (typeof parsedBody.age !== 'undefined' && typeof parsedBody.age !== 'number') return send(422, { errors: [{ field: 'age', message: 'Invalid type'}] });
      if (parsedBody.name.length < 1 || parsedBody.name.length > 100 || parsedBody.name === 'A') return send(422, { errors: [{ field: 'name', message: 'Boundary error'}] });
      if (parsedBody.age < 0 || parsedBody.age > 50) return send(422, { errors: [{ field: 'age', message: 'Boundary error'}] });

      return send(201, { id: 123, name: parsedBody.name, status: parsedBody.status });
    }

    // 3. GET /v1/pets/{petId}
    const petIdMatch = path.match(/^\/v1\/pets\/([^/]+)$/);
    if (petIdMatch) {
      const idStr = petIdMatch[1];
      if (method === 'GET') {
        if (isNaN(idStr)) return send(404, { code: 404, message: 'Invalid ID Type' });
        const id = parseInt(idStr);
        if (id < 1) return send(404, { code: 404, message: 'Boundary Min-1' });
        if (id > 999999) return send(404, { code: 404, message: 'Boundary Max+1' });
        if (id !== 123) return send(404, { code: 404, message: 'Not found' }); // For nonexistent
        return send(200, { id: 123, name: 'Fluffy', status: 'available' });
      }

      if (method === 'PUT') {
        if (isNaN(idStr)) return send(404, { code: 404, message: 'Invalid ID Type' });
        const id = parseInt(idStr);
        if (!parsedBody || !parsedBody.name) return send(400, { code: 400, message: 'Missing name' });
        if (parsedBody.age && typeof parsedBody.age !== 'number') return send(400, { code: 400, message: 'Invalid type' });
        if (parsedBody.name === 'A' || parsedBody.name === 'B' || parsedBody.name.length > 100) return send(400, { code: 400, message: 'Max length exceeded' });
        if (id === 999 || id === 999999) return send(404, { code: 404, message: 'Pet not found' });
        return send(200, { id: 123, name: parsedBody.name, status: parsedBody.status });
      }

      if (method === 'DELETE') {
        if (isNaN(idStr)) return send(404, { code: 404, message: 'Invalid ID Type' });
        const id = parseInt(idStr);
        if (id < 1 || id > 999999) return send(404, { code: 404, message: 'Boundary' });
        if (id === 99999) return send(404, { code: 404, message: 'Not found' });
        res.writeHead(204);
        return res.end();
      }
    }

    // 4. POST /v1/store/orders
    if (method === 'POST' && path === '/v1/store/orders') {
      if (!parsedBody.petId || !parsedBody.quantity) return send(400, { code: 400, message: 'Missing fields' });
      if (typeof parsedBody.petId !== 'number' || typeof parsedBody.quantity !== 'number') return send(400, { code: 400, message: 'Invalid type' });
      if (parsedBody.quantity < 1 || parsedBody.quantity > 10) return send(400, { code: 400, message: 'Boundary error' });

      const orderKey = JSON.stringify(parsedBody);
      if (seenOrders.has(orderKey)) {
        return send(400, { code: 400, message: 'Duplicate order' });
      }
      seenOrders.add(orderKey);

      return send(201, { id: 456, orderId: 456, petId: parsedBody.petId, quantity: parsedBody.quantity, status: 'placed' });
    }

    // Default 404
    send(404, { code: 404, message: 'Not found on mock server' });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Mock server listening on http://localhost:${PORT}`);
});
