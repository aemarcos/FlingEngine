#pragma once
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <cstdint>
namespace fling {
class NeuralGameAgent {
public:
    static constexpr std::size_t INPUT_COUNT=10,HIDDEN_COUNT=18,OUTPUT_COUNT=3,REPLAY_CAPACITY=64;
    using Input=std::array<float,INPUT_COUNT>;
    using Output=std::array<float,OUTPUT_COUNT>;
    NeuralGameAgent():NeuralGameAgent(static_cast<std::uint32_t>(std::chrono::steady_clock::now().time_since_epoch().count())){}
    explicit NeuralGameAgent(std::uint32_t seed){initialize(seed);}
    void initialize(std::uint32_t seed){
        randomState_=seed?seed:0x6D2B79F5u;
        float a=std::sqrt(6.f/static_cast<float>(INPUT_COUNT+HIDDEN_COUNT));
        float b=std::sqrt(6.f/static_cast<float>(HIDDEN_COUNT+OUTPUT_COUNT));
        for(auto& row:inputWeights_)for(float& v:row)v=randomRange(-a,a);
        for(auto& row:outputWeights_)for(float& v:row)v=randomRange(-b,b);
        for(float& v:hiddenBias_)v=randomRange(-.04f,.04f);
        for(float& v:outputBias_)v=randomRange(-.04f,.04f);
        replayCount_=replayCursor_=0;updateCount_=0;
    }
    Output predict(const Input& input)const{
        std::array<float,HIDDEN_COUNT> hidden{};forward(input,hidden);Output output{};
        for(std::size_t i=0;i<OUTPUT_COUNT;++i){
            float v=outputBias_[i];for(std::size_t h=0;h<HIDDEN_COUNT;++h)v+=outputWeights_[i][h]*hidden[h];
            output[i]=i<2?std::tanh(v):sigmoid(v);
        }return output;
    }
    float train(const Input& input,const Output& target,float lr){
        std::array<float,HIDDEN_COUNT> hidden{};forward(input,hidden);Output pred{};
        std::array<float,OUTPUT_COUNT> outDelta{};float loss=0.f;
        for(std::size_t i=0;i<OUTPUT_COUNT;++i){
            float v=outputBias_[i];for(std::size_t h=0;h<HIDDEN_COUNT;++h)v+=outputWeights_[i][h]*hidden[h];
            pred[i]=i<2?std::tanh(v):sigmoid(v);
            float desired=i<2?std::clamp(target[i],-1.f,1.f):std::clamp(target[i],0.f,1.f);
            float error=pred[i]-desired;loss+=error*error;
            float derivative=i<2?1.f-pred[i]*pred[i]:pred[i]*(1.f-pred[i]);
            outDelta[i]=error*derivative;
        }
        std::array<float,HIDDEN_COUNT> hiddenDelta{};
        const float rate=std::clamp(lr,.0001f,.08f);
        for(std::size_t h=0;h<HIDDEN_COUNT;++h){
            float back=0.f;for(std::size_t i=0;i<OUTPUT_COUNT;++i)back+=outDelta[i]*outputWeights_[i][h];
            hiddenDelta[h]=back*(1.f-hidden[h]*hidden[h]);
        }
        for(std::size_t i=0;i<OUTPUT_COUNT;++i){
            for(std::size_t h=0;h<HIDDEN_COUNT;++h)outputWeights_[i][h]-=rate*outDelta[i]*hidden[h];
            outputBias_[i]-=rate*outDelta[i];
        }
        for(std::size_t h=0;h<HIDDEN_COUNT;++h){
            for(std::size_t i=0;i<INPUT_COUNT;++i)inputWeights_[h][i]-=rate*hiddenDelta[h]*std::clamp(input[i],-1.f,1.f);
            hiddenBias_[h]-=rate*hiddenDelta[h];
        }
        ++updateCount_;return loss/static_cast<float>(OUTPUT_COUNT);
    }
    Output observeAndTrain(const Input& input,const Output& target,float lr=.025f,int steps=8){
        replay_[replayCursor_]={input,target};std::size_t newest=replayCursor_;
        replayCursor_=(replayCursor_+1)%REPLAY_CAPACITY;replayCount_=std::min(REPLAY_CAPACITY,replayCount_+1);
        steps=std::max(1,std::min(steps,32));
        for(int i=0;i<steps;++i){
            std::size_t index=i==0?newest:static_cast<std::size_t>(randomNext()%replayCount_);
            train(replay_[index].input,replay_[index].target,lr);
        }return predict(input);
    }
    float randomFloat(){return static_cast<float>(randomNext()&0x00FFFFFFu)/16777216.f;}
    std::uint32_t updateCount()const{return updateCount_;}
    float weightsMagnitude()const{
        float sum=0.f;
        for(const auto&r:inputWeights_)for(float v:r)sum+=std::fabs(v);
        for(const auto&r:outputWeights_)for(float v:r)sum+=std::fabs(v);
        for(float v:hiddenBias_)sum+=std::fabs(v);
        for(float v:outputBias_)sum+=std::fabs(v);
        return sum;
    }
private:
    struct Experience{Input input{};Output target{};};
    std::array<std::array<float,INPUT_COUNT>,HIDDEN_COUNT> inputWeights_{};
    std::array<float,HIDDEN_COUNT> hiddenBias_{};
    std::array<std::array<float,HIDDEN_COUNT>,OUTPUT_COUNT> outputWeights_{};
    std::array<float,OUTPUT_COUNT> outputBias_{};
    std::array<Experience,REPLAY_CAPACITY> replay_{};
    std::size_t replayCount_=0,replayCursor_=0;
    std::uint32_t randomState_=1u,updateCount_=0;
    static float sigmoid(float v){v=std::clamp(v,-16.f,16.f);return 1.f/(1.f+std::exp(-v));}
    std::uint32_t randomNext(){
        std::uint32_t x=randomState_;x^=x<<13;x^=x>>17;x^=x<<5;
        randomState_=x?x:0x6D2B79F5u;return randomState_;
    }
    float randomRange(float lo,float hi){return lo+(hi-lo)*randomFloat();}
    void forward(const Input& input,std::array<float,HIDDEN_COUNT>& hidden)const{
        for(std::size_t h=0;h<HIDDEN_COUNT;++h){
            float v=hiddenBias_[h];
            for(std::size_t i=0;i<INPUT_COUNT;++i)v+=inputWeights_[h][i]*std::clamp(input[i],-1.f,1.f);
            hidden[h]=std::tanh(v);
        }
    }
};
} // namespace fling
