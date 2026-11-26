import { env } from '../../config/env.js';
import { AppError } from '../../middleware/app-error.js';

export type TournamentData = {
  status: string;
  team_formation_mode: string;
};

// Internal service-to-service call — bypasses the API gateway.
// x-user-id is required by the tournament service for all endpoints;
// we pass a fixed system UUID since any non-empty value satisfies the check.
const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

export async function fetchTournament(tournamentId: string): Promise<TournamentData> {
  let response: Response;
  try {
    response = await fetch(
      `${env.tournamentServiceUrl}/api/v1/tournaments/${tournamentId}`,
      { headers: { 'x-user-id': SYSTEM_USER_ID } },
    );
  } catch {
    throw new AppError('SERVICE_UNAVAILABLE', 503, 'Tournament service is unavailable');
  }

  if (response.status === 404) {
    throw new AppError('TOURNAMENT_NOT_FOUND', 404, 'Tournament not found');
  }

  if (!response.ok) {
    throw new AppError('SERVICE_UNAVAILABLE', 503, 'Tournament service returned an unexpected error');
  }

  const body = (await response.json()) as { data: { tournament: TournamentData } };
  return body.data.tournament;
}
