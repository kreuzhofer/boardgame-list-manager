import { Response } from 'express';
import { GameEvent } from '../types';

interface SSEClient {
  id: string;
  eventId: string;
  response: Response;
}

/**
 * SSEManager - Singleton service for managing Server-Sent Events connections
 * Handles client connection management and event broadcasting
 */
class SSEManager {
  private clients: Map<string, SSEClient> = new Map();

  /**
   * Add a new client connection
   */
  addClient(id: string, eventId: string, response: Response): void {
    this.clients.set(id, { id, eventId, response });
  }

  /**
   * Remove a client connection
   */
  removeClient(id: string): void {
    this.clients.delete(id);
  }

  /**
   * Send a game event to all clients connected to this event
   */
  broadcast(eventId: string, event: GameEvent): void {
    const data = JSON.stringify(event);
    const message = `data: ${data}\n\n`;

    const disconnectedClients: string[] = [];

    this.clients.forEach((client) => {
      if (client.eventId !== eventId) return;
      try {
        client.response.write(message);
      } catch {
        // Client disconnected, mark for removal
        disconnectedClients.push(client.id);
      }
    });

    // Clean up disconnected clients
    disconnectedClients.forEach((id) => this.removeClient(id));
  }

  /**
   * Get count of connected clients (for monitoring)
   */
  getClientCount(): number {
    return this.clients.size;
  }

  /**
   * Check if a client is connected
   */
  hasClient(id: string): boolean {
    return this.clients.has(id);
  }

  /**
   * Clear all clients (useful for testing)
   */
  clearClients(): void {
    this.clients.clear();
  }
}

// Export singleton instance
export const sseManager = new SSEManager();

// Export class for testing
export { SSEManager };
