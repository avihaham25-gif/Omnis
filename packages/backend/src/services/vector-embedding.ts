/**
 * Vector Embedding Service — generates and manages vector embeddings for analytical reports.
 * Uses Ollama's nomic-embed-text model to create semantic embeddings for vector similarity search.
 *
 * Embedding input is composed from: concatenated conclusions + sub-topic name + super-topic name
 * with room_authority_score and truth_quality_index included as metadata context.
 *
 * Graceful fallback: if the embedding model is unavailable, logs the error and returns null.
 * Never throws — callers can safely fire-and-forget embedding generation.
 */

import type { AnalyticalReport } from './report-engine.js';
import { pool } from '../db/connection.js';

// ============================================================================
// Configuration
// ============================================================================

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const EMBEDDING_TIMEOUT_MS = 10_000; // 10-second timeout to prevent blocking

// ============================================================================
// Types / Interfaces
// ============================================================================

/** Result from a vector similarity search */
export interface SimilarReport {
  reportId: string;
  subTopicId: string;
  similarityScore: number;
  createdAt: Date;
}

/** Metadata stored alongside the embedding vector */
export interface EmbeddingMetadata {
  reportId: string;
  subTopicId: string;
  roomAuthorityScore: number;
  truthQualityIndex: number;
  createdAt: Date;
}

/** Ollama embedding API response shape */
interface OllamaEmbeddingResponse {
  embedding: number[];
}

// ============================================================================
// Core Functions
// ============================================================================

/**
 * Generates a vector embedding for an analytical report using Ollama (nomic-embed-text).
 *
 * Composes the embedding input from:
 * - All conclusions joined by newline
 * - Sub-topic name (subTopicId as proxy)
 * - Super-topic name (superTopicId as proxy)
 * - Context metadata: room_authority_score, truth_quality_index
 *
 * @param report - The analytical report to generate an embedding for
 * @returns The embedding vector (number[]) on success, or null on failure
 */
export async function generateReportEmbedding(
  report: AnalyticalReport
): Promise<number[] | null> {
  try {
    // Compose embedding input text
    const embeddingInput = composeEmbeddingInput(report);

    // Call Ollama embedding API with timeout
    const embedding = await callOllamaEmbedding(embeddingInput);

    return embedding;
  } catch (err) {
    // Graceful fallback: log error and return null (never throw)
    console.error(
      `[VectorEmbedding] Failed to generate embedding for report ${report.id}: ${err instanceof Error ? err.message : 'unknown error'}`
    );
    return null;
  }
}

/**
 * Composes the text input for embedding generation.
 * Concatenates: conclusions (newline-separated) + sub-topic + super-topic + metadata context.
 */
export function composeEmbeddingInput(report: AnalyticalReport): string {
  const conclusionsText = report.conclusions.join('\n');
  const topicContext = `Sub-topic: ${report.subTopicId}\nSuper-topic: ${report.superTopicId}`;
  const metadataContext = `Authority Score: ${report.roomAuthorityScore}/100, Truth Quality: ${report.truthQualityIndex}/10`;

  return `${conclusionsText}\n${topicContext}\n${metadataContext}`;
}

/**
 * Calls the Ollama embedding API with the specified text input.
 * Implements a 10-second timeout to prevent blocking.
 *
 * @param text - The text to generate an embedding for
 * @returns The embedding vector (number[])
 * @throws If the API call fails or times out
 */
async function callOllamaEmbedding(text: string): Promise<number[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), EMBEDDING_TIMEOUT_MS);

  try {
    const res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        prompt: text,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Ollama embedding HTTP ${res.status}: ${errorText.slice(0, 100)}`);
    }

    const data = (await res.json()) as OllamaEmbeddingResponse;

    if (!data.embedding || !Array.isArray(data.embedding) || data.embedding.length === 0) {
      throw new Error('Ollama embedding response missing or empty embedding array');
    }

    return data.embedding;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ============================================================================
// Storage Functions
// ============================================================================

/**
 * Stores a report embedding vector with metadata into the `report_embeddings` table.
 *
 * Inserts the embedding in pgvector format alongside report_id, sub_topic_id, and created_at.
 * Handles all failures gracefully: logs the error and returns false (never throws).
 *
 * @param reportId - The UUID of the saved report
 * @param subTopicId - The UUID of the sub-topic
 * @param embedding - The embedding vector (number[])
 * @returns true on success, false on failure
 */
export async function storeReportEmbedding(
  reportId: string,
  subTopicId: string,
  embedding: number[]
): Promise<boolean> {
  try {
    // Format embedding as pgvector string: '[0.1, 0.2, ...]'
    const embeddingStr = `[${embedding.join(',')}]`;

    await pool.query(
      `INSERT INTO report_embeddings (report_id, sub_topic_id, embedding, created_at)
       VALUES ($1, $2, $3, NOW())`,
      [reportId, subTopicId, embeddingStr]
    );

    return true;
  } catch (err) {
    console.error(
      `[VectorEmbedding] Failed to store embedding for report ${reportId}: ${err instanceof Error ? err.message : 'unknown error'}`
    );
    return false;
  }
}

// ============================================================================
// Vector Similarity Search
// ============================================================================

/**
 * Searches for similar reports using pgvector cosine similarity.
 *
 * Queries the report_embeddings table using the cosine distance operator (`<=>`)
 * and returns up to `limit` results ranked by similarity score (highest first).
 *
 * Supports optional sub_topic_id filtering for combined vector + metadata search.
 *
 * @param queryEmbedding - The embedding vector to search against
 * @param subTopicId - Optional filter to restrict search to a specific sub-topic
 * @param limit - Maximum number of results to return (default 10, capped at 10)
 * @returns Array of SimilarReport objects ranked by similarity, or empty array on error
 */
export async function searchSimilarReports(
  queryEmbedding: number[],
  subTopicId?: string,
  limit: number = 10
): Promise<SimilarReport[]> {
  try {
    // Cap limit to 10 as per requirement 12.6
    const effectiveLimit = Math.min(Math.max(1, limit), 10);

    // Convert embedding array to pgvector string format: '[0.1, 0.2, ...]'
    const vectorString = `[${queryEmbedding.join(',')}]`;

    let query: string;
    let params: (string | number)[];

    if (subTopicId) {
      // Combined vector + metadata search with sub_topic_id filter
      query = `
        SELECT report_id, sub_topic_id, 1 - (embedding <=> $1::vector) AS similarity_score, created_at
        FROM report_embeddings
        WHERE sub_topic_id = $2
        ORDER BY embedding <=> $1::vector
        LIMIT $3
      `;
      params = [vectorString, subTopicId, effectiveLimit];
    } else {
      // Pure vector similarity search
      query = `
        SELECT report_id, sub_topic_id, 1 - (embedding <=> $1::vector) AS similarity_score, created_at
        FROM report_embeddings
        ORDER BY embedding <=> $1::vector
        LIMIT $2
      `;
      params = [vectorString, effectiveLimit];
    }

    const result = await pool.query(query, params);

    return result.rows.map((row: { report_id: string; sub_topic_id: string; similarity_score: number; created_at: Date }) => ({
      reportId: row.report_id,
      subTopicId: row.sub_topic_id,
      similarityScore: parseFloat(String(row.similarity_score)),
      createdAt: new Date(row.created_at),
    }));
  } catch (err) {
    // Graceful error handling: log and return empty array (never throw)
    console.error(
      `[VectorEmbedding] searchSimilarReports failed: ${err instanceof Error ? err.message : 'unknown error'}`
    );
    return [];
  }
}

// ============================================================================
// Exports for testing
// ============================================================================

export { OLLAMA_URL, EMBEDDING_MODEL, EMBEDDING_TIMEOUT_MS };
