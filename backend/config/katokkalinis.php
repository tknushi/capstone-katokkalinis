<?php

return [
    'facilities' => [
        'depot' => [
            'name' => env('KATOK_DEPOT_NAME', 'CLENRO Central Depot'),
            'latitude' => (float) env('KATOK_DEPOT_LAT', 8.4810),
            'longitude' => (float) env('KATOK_DEPOT_LNG', 124.6498),
        ],
        'landfill' => [
            'name' => env('KATOK_LANDFILL_NAME', 'Sanitary Landfill (Pagalungan)'),
            'latitude' => (float) env('KATOK_LANDFILL_LAT', 8.4190),
            'longitude' => (float) env('KATOK_LANDFILL_LNG', 124.5970),
        ],
    ],
];
