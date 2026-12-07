// Drives gebeta.h with a masked random agent, with no trainer or GPU. Build via sync.sh.
#include "gebeta.h"
int main(void){
  static obs_t obs[15]; static float act[1], rew[1], term[1]; static unsigned char mask[6];
  Env e; memset(&e,0,sizeof e);
  Dict* kw = NULL; (void)kw;
  e.num_agents=1; e.opponent=1; e.random_prob=0.25f; e.rng=7;
  e.agents[0].observations=obs; e.agents[0].actions=act; e.agents[0].rewards=rew; e.agents[0].terminals=term; e.agents[0].action_mask=mask;
  puf_reset(&e);
  long steps=0, games=0, inv=0; float tot=0;
  for(int i=0;i<2000000;i++){
    int k=0,opts[6]; for(int p=0;p<6;p++) if(mask[p]) opts[k++]=p;
    if(!k){fprintf(stderr,"no legal at step %d\n",i);return 1;}
    act[0]=opts[rand_r(&e.rng)%k]; puf_step(&e); steps++;
    if(term[0]){games++; tot+=rew[0];}
  }
  printf("steps %ld games %ld invalids %.0f mean result vs greedy opponent %.3f\n",steps,games,e.log.invalids,tot/games);
  return 0;}
