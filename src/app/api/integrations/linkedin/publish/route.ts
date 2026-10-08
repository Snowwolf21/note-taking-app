import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'This LinkedIn publishing endpoint is retired. Use the social destinations publisher.' },
    { status: 410 }
  );
}
