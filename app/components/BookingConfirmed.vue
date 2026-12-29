<script setup lang="ts">
const props = defineProps<{ confirmation: BookingConfirmation }>()
const emit = defineEmits<{ close: [] }>()

const { salon } = useSalonOffer()
const day = computed(() => formatDateParts(props.confirmation.date))
const ticket = useTemplateRef('ticket')
const ticketId = useId()

onMounted(() => ticket.value?.focus())
</script>

<template>
  <div class="m-auto flex w-full max-w-120 flex-col items-center">
    <svg viewBox="0 0 120 120" class="tick -mb-1 size-30" aria-hidden="true">
      <!-- pathLength makes every stroke 1 long, so the drawing animation needs no real lengths. -->
      <g class="rays">
        <line v-for="ray in 10" :key="ray" x1="60" y1="22" x2="60" y2="6" pathLength="1" :transform="`rotate(${ray * 36} 60 60)`" />
      </g>
      <circle class="disc" cx="60" cy="60" r="32" />
      <path class="check" d="m48 61 8.5 8.5L73 52" pathLength="1" />
    </svg>

    <!-- Screen readers get this from the dialog title and the ticket's label. -->
    <p class="rise text-lg font-semibold text-highlighted" aria-hidden="true">
      Wizyta umówiona
    </p>

    <div ref="ticket" tabindex="-1" role="group" aria-label="Wizyta umówiona" :aria-describedby="ticketId" class="rise ticket mt-5 mb-7 w-full outline-none [--delay:650ms]">
      <div :id="ticketId" class="flex">
        <p class="stub flex w-26 shrink-0 flex-col items-center justify-center rounded-lg border-r-2 border-dashed border-white/50 bg-primary py-5 text-sm text-inverted sm:w-34">
          <span>{{ day.weekday }}</span>
          <strong class="text-5xl font-semibold tracking-tight sm:text-6xl">{{ day.day }}</strong>
          <span>{{ day.month }}</span>
        </p>
        <div class="details min-w-0 flex-1 rounded-lg bg-default py-4 pr-4 pl-5 text-sm sm:pt-5 sm:pr-5 sm:pl-6">
          <p class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">
            {{ formatHours(confirmation) }}
          </p>
          <p class="mt-1.5 text-base font-medium break-words text-highlighted">
            {{ confirmation.service.name }}
          </p>
          <p class="break-words text-muted">
            {{ confirmation.employee.name }} {{ confirmation.employee.last_name }}
          </p>
          <div class="mt-4 flex flex-col justify-between gap-x-3 border-t border-default pt-3 sm:flex-row">
            <p class="text-muted">
              {{ salon.address.street }}, {{ salon.address.city }}
            </p>
            <p class="font-semibold whitespace-nowrap text-highlighted">
              {{ formatPrice(confirmation.price) }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <UButton label="Zamknij" class="rise [--delay:850ms]" @click="emit('close')" />
  </div>
</template>

<style scoped>
.tick {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.disc {
  fill: var(--ui-primary);
  transform-origin: 60px 60px;
}

.check {
  stroke: var(--ui-bg);
  stroke-width: 5;
}

/* Only seen while they fly out. */
.rays {
  stroke: var(--ui-color-primary-400);
  stroke-width: 3;
  opacity: 0;
}

/* A filter follows the cut-out notches, which a border or box shadow would not. */
.ticket {
  filter: drop-shadow(0 0 0.5px var(--ui-color-neutral-400)) drop-shadow(0 4px 8px rgb(0 0 0 / 8%));
}

/* Half a notch in the top and bottom corner where the two parts meet; each mask layer covers one half of the height. */
.stub,
.details {
  --notch: transparent 9px, black 9.5px;
  mask:
    radial-gradient(circle at var(--edge) 0, var(--notch)) 0 0 / 100% 51% no-repeat,
    radial-gradient(circle at var(--edge) 100%, var(--notch)) 0 100% / 100% 51% no-repeat;
}

.stub {
  --edge: 100%;
}

.details {
  --edge: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .rise {
    animation: rise 500ms cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 550ms) both;
  }

  .disc {
    animation: pop 500ms cubic-bezier(0.34, 1.7, 0.64, 1) both;
  }

  .check {
    stroke-dasharray: 1 2;
    animation: draw 300ms cubic-bezier(0.22, 1, 0.36, 1) 280ms both;
  }

  .rays {
    animation: flash 600ms ease-out 250ms both;
  }

  .rays line {
    stroke-dasharray: 1 2;
    animation: fly 600ms cubic-bezier(0.22, 1, 0.36, 1) 250ms both;
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}

@keyframes pop {
  from {
    transform: scale(0);
  }
}

/* Hidden at the start, because the round line cap shows as a dot even at zero length. */
@keyframes draw {
  from {
    stroke-dashoffset: 1;
    opacity: 0;
  }

  1% {
    opacity: 1;
  }
}

@keyframes fly {
  from {
    stroke-dashoffset: 1;
  }

  to {
    stroke-dashoffset: -0.6;
  }
}

@keyframes flash {
  1%,
  60% {
    opacity: 1;
  }
}
</style>
